// What this device remembers about the signed-in account, so the app still opens
// with its data when there is no connection.

import { db, type AppDatabase } from '../db'
import { resetDevice } from './data'
import { countPending, deviceOwner } from './sync/engine'

export interface Account {
  id: string
  email: string
  name: string
  /** ISO time the account was made. */
  createdAt?: string
}

export async function rememberAccount(account: Account | null, database: AppDatabase = db): Promise<void> {
  if (account) await database.settings.put({ key: 'account', value: JSON.stringify(account) })
  else await database.settings.delete('account')
}

export async function rememberedAccount(database: AppDatabase = db): Promise<Account | null> {
  const value = (await database.settings.get('account'))?.value
  if (!value) return null
  try {
    return JSON.parse(value) as Account
  } catch {
    return null
  }
}

/** Marks that this account's data has been downloaded here at least once. */
export const markRestored = (userId: string, database: AppDatabase = db) =>
  database.settings.put({ key: 'restored', value: userId })

export const restoredFor = async (database: AppDatabase = db) => (await database.settings.get('restored'))?.value ?? null

/**
 * The server says nobody is signed in, without anyone pressing "Sign out" here: the
 * session expired, or was ended from another device. With nothing waiting, the
 * account already has it all, so its data leaves this device. Unsaved changes are
 * kept for when that person signs in again.
 */
export async function sessionEnded(database: AppDatabase = db): Promise<void> {
  await database.transaction('rw', database.expenses, database.categories, database.settings, async () => {
    await rememberAccount(null, database)
    if ((await deviceOwner(database)) && (await countPending(database)) === 0) await resetDevice(database)
  })
}
