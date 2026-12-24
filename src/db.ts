// Everything is stored in the browser (IndexedDB), so the app works with no
// connection. Signing in only adds a copy on a server; see lib/sync.

import Dexie, { type EntityTable } from 'dexie'
import type { Setting, StoredCategory, StoredExpense } from './types'
import { storedDefaults } from './lib/categories'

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

  // Runs once, when the database is first created.
  database.on('populate', (transaction) => {
    void transaction.table('categories').bulkAdd(storedDefaults())
  })

  return database
}

export const db = createDatabase()
