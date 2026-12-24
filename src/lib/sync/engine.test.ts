import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createDatabase, type AppDatabase } from '../../db'
import type { StoredExpense } from '../../types'
import { claimDevice, countPending, deviceOwner, moveDeviceTo, syncOnce } from './engine'
import { CODECS, type RemoteRow, type RemoteStore, type SyncTable } from './rows'

/** An in-memory server that behaves like the SQL script: stamps each write and ignores older copies. */
class FakeServer implements RemoteStore {
  tables: Record<SyncTable, Map<string, RemoteRow>> = { categories: new Map(), expenses: new Map(), settings: new Map() }
  offline = false
  beforePush?: () => Promise<void>
  private clock = Date.parse('2026-12-01T00:00:00Z')

  async pull(name: SyncTable, since: string | null) {
    if (this.offline) throw new Error('offline')
    return [...this.tables[name].values()]
      .filter((row) => !since || Date.parse(row.server_updated_at!) >= Date.parse(since))
      .sort((a, b) => a.server_updated_at!.localeCompare(b.server_updated_at!))
      .map((row) => ({ ...row }))
  }

  async push(name: SyncTable, rows: RemoteRow[]) {
    if (this.offline) throw new Error('offline')
    await this.beforePush?.()
    for (const row of rows) {
      const key = String(row[CODECS[name].key])
      const current = this.tables[name].get(key)
      if (current && row.updated_at < current.updated_at) continue
      this.clock += 60_000 * 5
      this.tables[name].set(key, { ...row, server_updated_at: new Date(this.clock).toISOString() })
    }
  }
}

let devices = 0
const device = () => createDatabase(`device-${++devices}`)

const expense = (changes: Partial<StoredExpense> = {}): StoredExpense => ({
  id: 'e1',
  amount: 100_00,
  categoryId: 'food',
  date: '2026-12-01',
  note: 'Lunch',
  paymentMethod: 'upi',
  createdAt: 1,
  updatedAt: 1000,
  dirty: 1,
  deleted: false,
  ...changes,
})

const note = async (database: AppDatabase, id = 'e1') => (await database.expenses.get(id))?.note

describe('sync', () => {
  it('copies expenses from one device to another', async () => {
    const [server, a, b] = [new FakeServer(), device(), device()]
    await a.expenses.add(expense())

    expect(await syncOnce(server, a)).toEqual({ pulled: 0, pushed: 1 })
    await syncOnce(server, b)

    expect(await b.expenses.get('e1')).toEqual(expense({ dirty: 0 }))
    expect(await countPending(a)).toBe(0)
  })

  it('keeps the newest change on both devices', async () => {
    const [server, a, b] = [new FakeServer(), device(), device()]
    await a.expenses.add(expense())
    await syncOnce(server, a)
    await syncOnce(server, b)

    await a.expenses.update('e1', { note: 'from A', updatedAt: 2000, dirty: 1 })
    await b.expenses.update('e1', { note: 'from B', updatedAt: 3000, dirty: 1 })
    await syncOnce(server, a)
    await syncOnce(server, b)
    await syncOnce(server, a)

    expect(await note(a)).toBe('from B')
    expect(await note(b)).toBe('from B')
  })

  it('does not let an older offline change overwrite a newer one', async () => {
    const [server, a, b] = [new FakeServer(), device(), device()]
    await a.expenses.add(expense())
    await syncOnce(server, a)
    await syncOnce(server, b)

    await b.expenses.update('e1', { note: 'older, made offline', updatedAt: 2000, dirty: 1 })
    await a.expenses.update('e1', { note: 'newer', updatedAt: 3000, dirty: 1 })
    await syncOnce(server, a)
    await syncOnce(server, b)

    expect(await note(b)).toBe('newer')
    expect(server.tables.expenses.get('e1')?.note).toBe('newer')
    expect(await countPending(b)).toBe(0)
  })

  it('passes deletions on', async () => {
    const [server, a, b] = [new FakeServer(), device(), device()]
    await a.expenses.add(expense())
    await syncOnce(server, a)
    await syncOnce(server, b)

    await a.expenses.update('e1', { deleted: true, updatedAt: 2000, dirty: 1 })
    await syncOnce(server, a)
    await syncOnce(server, b)

    expect((await b.expenses.get('e1'))?.deleted).toBe(true)
  })

  it('never uploads demo rows or device-only settings', async () => {
    const [server, a] = [new FakeServer(), device()]
    await a.expenses.add(expense({ sample: true, dirty: 0 }))
    await a.settings.put({ key: 'sampleBudgets', value: '{}' })
    await claimDevice('me', a)

    await syncOnce(server, a)

    expect(server.tables.expenses.size).toBe(0)
    expect(server.tables.settings.size).toBe(0)
  })

  it('uploads categories you changed, not the untouched defaults', async () => {
    const [server, a, b] = [new FakeServer(), device(), device()]
    await a.categories.update('food', { budget: 5000_00, updatedAt: 2000, dirty: 1 })
    await a.settings.put({ key: 'currency', value: 'USD', updatedAt: 2000, dirty: 1 })

    await syncOnce(server, a)
    await syncOnce(server, b)

    expect([...server.tables.categories.keys()]).toEqual(['food'])
    expect((await b.categories.get('food'))?.budget).toBe(5000_00)
    expect((await b.settings.get('currency'))?.value).toBe('USD')
    expect(await b.categories.count()).toBe(10)
  })

  it('keeps a change made during an upload for the next round', async () => {
    const [server, a] = [new FakeServer(), device()]
    await a.expenses.add(expense())
    server.beforePush = async () => {
      server.beforePush = undefined
      await a.expenses.update('e1', { note: 'edited mid-upload', updatedAt: 5000, dirty: 1 })
    }

    await syncOnce(server, a)
    expect(await countPending(a)).toBe(1)

    await syncOnce(server, a)
    expect(server.tables.expenses.get('e1')?.note).toBe('edited mid-upload')
    expect(await countPending(a)).toBe(0)
  })

  it('keeps changes waiting while offline', async () => {
    const [server, a] = [new FakeServer(), device()]
    await a.expenses.add(expense())
    server.offline = true

    await expect(syncOnce(server, a)).rejects.toThrow('offline')
    expect(await countPending(a)).toBe(1)
  })

  it('uploads everything again when moved to another account', async () => {
    const [first, second, a] = [new FakeServer(), new FakeServer(), device()]
    await claimDevice('one', a)
    await a.expenses.add(expense())
    await a.categories.update('food', { budget: 100, updatedAt: 2000, dirty: 1 })
    await syncOnce(first, a)

    await moveDeviceTo('two', a)
    await syncOnce(second, a)

    expect(await deviceOwner(a)).toBe('two')
    expect(second.tables.expenses.size).toBe(1)
    expect([...second.tables.categories.keys()]).toEqual(['food'])
  })
})
