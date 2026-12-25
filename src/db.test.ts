// Devices that used the Supabase sync must not lose anything when accounts arrive.

import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { createDatabase } from './db'
import { sessionEnded } from './lib/account'
import { countPending, deviceOwner } from './lib/sync/engine'

const expense = (id: string, extra: object = {}) => ({
  id, amount: 100, categoryId: 'food', date: '2026-12-01', note: id, paymentMethod: 'upi',
  createdAt: 1, updatedAt: 5, dirty: 0, deleted: false, ...extra,
})
const category = (id: string, updatedAt: number) => ({
  id, name: id, icon: '', budget: 0, fixed: false, position: 1, updatedAt, dirty: 0, deleted: false,
})

/** A database as the previous version of the app left it. */
async function oldDevice(name: string) {
  const old = new Dexie(name)
  old.version(1).stores({ expenses: 'id, date, categoryId, dirty', categories: 'id, dirty', settings: 'key, dirty' })
  await old.table('expenses').bulkAdd([expense('mine'), expense('demo', { sample: true })])
  await old.table('categories').bulkAdd([category('food', 7), category('rent', 0)])
  await old.table('settings').bulkAdd([
    { key: 'syncUserId', value: 'old-supabase-account' },
    { key: 'cursor:expenses', value: '2026-12-01T00:00:00.000Z' },
    { key: 'currency', value: 'INR', updatedAt: 3, dirty: 0 },
  ])
  old.close()
}

describe('a device that used the old sync', () => {
  it('keeps its data, belonging to no account and waiting to be saved', async () => {
    await oldDevice('used-old-sync')
    const database = createDatabase('used-old-sync')

    expect(await deviceOwner(database)).toBeUndefined()
    expect(await database.settings.where('key').startsWith('cursor:').count()).toBe(0)
    expect((await database.expenses.get('mine'))?.dirty).toBe(1)
    expect((await database.expenses.get('demo'))?.dirty).toBe(0) // sample rows never leave the device
    expect((await database.categories.get('food'))?.dirty).toBe(1)
    expect((await database.categories.get('rent'))?.dirty).toBe(0) // an untouched default
    expect((await database.settings.get('currency'))?.dirty).toBe(1)
    expect(await countPending(database)).toBe(3)

    await sessionEnded(database) // what the app does on finding nobody signed in
    expect(await database.expenses.count()).toBe(2)
  })
})
