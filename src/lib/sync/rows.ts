// How local rows map to the server's tables (see supabase/migrations).

import type { PaymentMethod, Setting, StoredCategory, StoredExpense } from '../../types'
import { cleanText } from '../text'

export type SyncTable = 'categories' | 'expenses' | 'settings'

/** Categories first, so an expense never arrives before the category it uses. */
export const TABLES: SyncTable[] = ['categories', 'expenses', 'settings']

/** Settings shared between devices. The rest (sync progress, demo markers) stay on this device. */
export const SYNCED_SETTINGS = ['currency']

/** A row in the server's shape. */
export type RemoteRow = Record<string, unknown> & { updated_at: number; server_updated_at?: string }

export interface RemoteStore {
  /** Rows changed at or after `since` (all of them when null), oldest change first. */
  pull(table: SyncTable, since: string | null): Promise<RemoteRow[]>
  /** Adds or updates rows. The server ignores a copy older than what it has. */
  push(table: SyncTable, rows: RemoteRow[]): Promise<void>
}

/** The database refused the rows themselves, so sending them again unchanged will not help. */
export class RejectedRowsError extends Error {}

interface Codec<Local> {
  table: string
  key: 'id' | 'key'
  toRemote(row: Local): RemoteRow
  fromRemote(row: RemoteRow): Local
}

/** Text the database cannot store would make it refuse the row, so it is cleaned on the way out. */
const storable = (row: RemoteRow) =>
  Object.fromEntries(
    Object.entries(row).map(([name, value]) => [name, typeof value === 'string' ? cleanText(value) : value]),
  ) as RemoteRow

const expenses: Codec<StoredExpense> = {
  table: 'et_expenses',
  key: 'id',
  toRemote: (e) =>
    storable({
      id: e.id,
      amount: e.amount,
      category_id: e.categoryId,
      date: e.date,
      note: e.note,
      payment_method: e.paymentMethod,
      created_at: e.createdAt,
      updated_at: e.updatedAt,
      deleted: e.deleted,
    }),
  fromRemote: (row) => ({
    id: String(row.id),
    amount: Number(row.amount),
    categoryId: String(row.category_id),
    date: String(row.date),
    note: String(row.note ?? ''),
    paymentMethod: row.payment_method as PaymentMethod,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    deleted: Boolean(row.deleted),
    dirty: 0,
  }),
}

const categories: Codec<StoredCategory> = {
  table: 'et_categories',
  key: 'id',
  toRemote: (c) =>
    storable({
      id: c.id,
      name: c.name,
      icon: c.icon,
      budget: c.budget,
      fixed: c.fixed,
      position: c.position,
      updated_at: c.updatedAt,
      deleted: c.deleted,
    }),
  fromRemote: (row) => ({
    id: String(row.id),
    name: String(row.name),
    icon: String(row.icon ?? ''),
    budget: Number(row.budget),
    fixed: Boolean(row.fixed),
    position: Number(row.position),
    updatedAt: Number(row.updated_at),
    deleted: Boolean(row.deleted),
    dirty: 0,
  }),
}

const settings: Codec<Setting> = {
  table: 'et_settings',
  key: 'key',
  toRemote: (s) => storable({ key: s.key, value: s.value, updated_at: s.updatedAt ?? 0 }),
  fromRemote: (row) => ({ key: String(row.key), value: String(row.value), updatedAt: Number(row.updated_at), dirty: 0 }),
}

export const CODECS = { expenses, categories, settings }
