// Everything is stored in the browser (IndexedDB), so the app works with no
// connection. An account keeps a copy on a server; see lib/sync.

import Dexie, { type EntityTable } from 'dexie'
import type { Setting, StoredCategory, StoredExpense } from './types'
import { storedDefaults } from './lib/categories'
import { SYNCED_SETTINGS } from './lib/sync/rows'

export type AppDatabase = Dexie & {
  expenses: EntityTable<StoredExpense, 'id'>
  categories: EntityTable<StoredCategory, 'id'>
  settings: EntityTable<Setting, 'key'>
}

export function createDatabase(name = 'expense-tracker'): AppDatabase {
  const database = new Dexie(name) as AppDatabase

  database.version(1).stores({
    expenses: 'id, date, categoryId, dirty',
    categories: 'id, dirty',
    settings: 'key, dirty',
  })

  // Version 2: the Supabase sync that came before accounts is gone. Forget what it noted
  // here, or its account would look like somebody else's, and mark the data as not yet
  // saved, so the first account signed in on this device receives it.
  database
    .version(2)
    .stores({})
    .upgrade(async (transaction) => {
      const settings = transaction.table('settings')
      await settings.delete('syncUserId')
      await settings.where('key').startsWith('cursor:').delete()
      await transaction.table('expenses').toCollection().modify((e) => {
        if (!e.sample) e.dirty = 1
      })
      // Untouched default categories have nothing to upload.
      await transaction.table('categories').toCollection().modify((c) => {
        if (c.updatedAt > 0) c.dirty = 1
      })
      await settings.toCollection().modify((s) => {
        if (SYNCED_SETTINGS.includes(s.key)) s.dirty = 1
      })
    })

  // Runs once, when the database is first created.
  database.on('populate', (transaction) => {
    void transaction.table('categories').bulkAdd(storedDefaults())
  })

  return database
}

export const db = createDatabase()
