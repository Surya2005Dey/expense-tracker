import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { createDatabase, type AppDatabase } from '../../db'
import { resetDevice } from '../data'
import type { StoredExpense } from '../../types'
import { claimDevice, countPending, DeviceChangedError, syncOnce } from './engine'
import { CODECS, RejectedRowsError, type RemoteRow, type RemoteStore, type SyncTable } from './rows'

/** An in-memory server that behaves like the SQL script: stamps each write and ignores older copies. */
class FakeServer implements RemoteStore {
  tables: Record<SyncTable, Map<string, RemoteRow>> = { categories: new Map(), expenses: new Map(), settings: new Map() }
  offline = false
  beforePush?: () => Promise<void>
  /** Rows the database would refuse, such as a broken character. One refuses its whole batch. */
  rejects?: (row: RemoteRow) => boolean
  asked: (string | null)[] = []
  private clock = Date.parse('2026-12-01T00:00:00Z')

  async pull(name: SyncTable, since: string | null) {
    if (this.offline) throw new Error('offline')
    if (name === 'expenses') this.asked.push(since)
    return [...this.tables[name].values()]
      .filter((row) => !since || Date.parse(row.server_updated_at!) >= Date.parse(since))
      .sort((a, b) => a.server_updated_at!.localeCompare(b.server_updated_at!))
      .map((row) => ({ ...row }))
  }

  async push(name: SyncTable, rows: RemoteRow[]) {
    if (this.offline) throw new Error('offline')
    await this.beforePush?.()
    if (rows.some((row) => this.rejects?.(row))) throw new RejectedRowsError('invalid input')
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

  it('writes nothing once the device has been cleared', async () => {
    const [server, a, b] = [new FakeServer(), device(), device()]
    await a.expenses.add(expense())
    await syncOnce(server, a)
    await claimDevice('one', b)
    const pull = server.pull.bind(server)
    // Sign-out clears the device while the download is on its way.
    server.pull = async (name, since) => {
      const rows = await pull(name, since)
      await resetDevice(b)
      return rows
    }

    await expect(syncOnce(server, b)).rejects.toBeInstanceOf(DeviceChangedError)
    expect(await b.expenses.count()).toBe(0)
  })
})

describe('sync in awkward cases', () => {
  it('ends up the same everywhere when two changes carry the same time', async () => {
    const [server, a, b] = [new FakeServer(), device(), device()]
    await a.expenses.add(expense({ updatedAt: 10_000 }))
    await syncOnce(server, a)
    await syncOnce(server, b)

    await a.expenses.update('e1', { note: 'from A', updatedAt: 10_001, dirty: 1 })
    await b.expenses.update('e1', { note: 'from B', updatedAt: 10_001, dirty: 1 })
    await syncOnce(server, a)
    await syncOnce(server, b)
    await syncOnce(server, a)

    expect(await note(a)).toBe(await note(b))
    expect(server.tables.expenses.get('e1')?.note).toBe(await note(a))
  })

  it('does the same when the two uploads cross', async () => {
    const [server, a, b] = [new FakeServer(), device(), device()]
    await a.expenses.add(expense({ updatedAt: 10_000 }))
    await syncOnce(server, a)
    await syncOnce(server, b)

    await a.expenses.update('e1', { note: 'from A', updatedAt: 10_001, dirty: 1 })
    await b.expenses.update('e1', { note: 'from B', updatedAt: 10_001, dirty: 1 })
    server.beforePush = async () => {
      server.beforePush = undefined
      await syncOnce(server, a)
    }
    await syncOnce(server, b)
    await syncOnce(server, a)

    expect(await note(a)).toBe('from B')
    expect(await note(b)).toBe('from B')
  })

  it('uploads everything else when the server refuses one row', async () => {
    const [server, a] = [new FakeServer(), device()]
    server.rejects = (row) => row.note === 'bad'
    await a.expenses.bulkAdd([expense(), expense({ id: 'e2', note: 'bad' }), expense({ id: 'e3' })])
    await a.settings.put({ key: 'currency', value: 'USD', updatedAt: 2000, dirty: 1 })

    await expect(syncOnce(server, a)).rejects.toThrow(/1 change could not be uploaded/)

    expect([...server.tables.expenses.keys()].sort()).toEqual(['e1', 'e3'])
    expect(server.tables.settings.size).toBe(1)
    expect(await countPending(a)).toBe(1)
  })

  it('never uploads a demo budget, even on a category you changed', async () => {
    const [server, a] = [new FakeServer(), device()]
    await a.categories.update('food', { name: 'Eats', budget: 9800_00, updatedAt: 2000, dirty: 1 })
    await a.settings.put({ key: 'sampleBudgets', value: JSON.stringify({ food: 9800_00 }) })

    await syncOnce(server, a)
    await syncOnce(server, a)

    expect(server.tables.categories.get('food')).toMatchObject({ name: 'Eats', budget: 0 })
    expect((await a.categories.get('food'))?.budget).toBe(9800_00)
  })

  it('keeps the account’s budget when a new device had only ticked "Fixed cost"', async () => {
    const [server, old, fresh] = [new FakeServer(), device(), device()]
    await old.categories.update('food', { budget: 5000_00, updatedAt: 2000, dirty: 1 })
    await syncOnce(server, old)

    await fresh.categories.update('food', { fixed: true, updatedAt: 9000, dirty: 1 })
    await syncOnce(server, fresh)
    await syncOnce(server, old)

    for (const database of [old, fresh]) {
      expect(await database.categories.get('food')).toMatchObject({ budget: 5000_00, fixed: true })
    }
  })

  it('stops re-reading old rows once nothing has changed for a while', async () => {
    const [server, a, b] = [new FakeServer(), device(), device()]
    await a.expenses.add(expense())
    await syncOnce(server, a)

    const now = vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000)
    try {
      await syncOnce(server, b) // first download
      await syncOnce(server, b) // soon after: looks a little further back
      now.mockReturnValue(1_800_000_000_000 + 3 * 60_000)
      await syncOnce(server, b) // one last look back, three minutes later
      await syncOnce(server, b)
    } finally {
      now.mockRestore()
    }

    const newest = server.tables.expenses.get('e1')!.server_updated_at!
    const [, first, soon, later, settled] = server.asked
    expect(first).toBeNull()
    expect(Date.parse(soon!)).toBeLessThan(Date.parse(newest))
    expect(later).toBe(soon)
    expect(Date.parse(settled!)).toBe(Date.parse(newest))
  })
})
