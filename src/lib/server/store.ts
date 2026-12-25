// Server only: reading and writing one account's rows. Every query is limited to
// the account id passed in, which callers take from the session and never from
// the request.

import type { RemoteRow, SyncTable } from '../sync/rows'
import { HttpError } from './http'

export type Query = (text: string, params: unknown[]) => Promise<Record<string, unknown>[]>

/** Rows per download request, and the most accepted per upload. */
export const PAGE = 1000
export const UPLOAD_LIMIT = 500

type Check = (value: unknown) => boolean

const text =
  (min: number, max: number): Check =>
  (value) =>
    typeof value === 'string' &&
    value.isWellFormed() &&
    !value.includes('\u0000') &&
    [...value].length >= min &&
    [...value].length <= max
const whole =
  (min: number): Check =>
  (value) =>
    Number.isSafeInteger(value) && (value as number) >= min
const flag: Check = (value) => typeof value === 'boolean'
const day: Check = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const time = Date.parse(`${value}T00:00:00Z`)
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value)
}
const paymentMethod: Check = (value) => ['cash', 'card', 'upi', 'bank'].includes(value as string)

type Column = [type: 'text' | 'bigint' | 'boolean' | 'date', check: Check]

const TABLES: Record<SyncTable, { key: string; columns: Record<string, Column> }> = {
  expenses: {
    key: 'id',
    columns: {
      id: ['text', text(1, 64)],
      amount: ['bigint', whole(1)],
      category_id: ['text', text(1, 64)],
      date: ['date', day],
      note: ['text', text(0, 200)],
      payment_method: ['text', paymentMethod],
      created_at: ['bigint', whole(0)],
      updated_at: ['bigint', whole(0)],
      deleted: ['boolean', flag],
    },
  },
  categories: {
    key: 'id',
    columns: {
      id: ['text', text(1, 64)],
      name: ['text', text(1, 60)],
      icon: ['text', text(0, 16)],
      budget: ['bigint', whole(0)],
      fixed: ['boolean', flag],
      position: ['bigint', whole(Number.MIN_SAFE_INTEGER)],
      updated_at: ['bigint', whole(0)],
      deleted: ['boolean', flag],
    },
  },
  settings: {
    key: 'key',
    columns: {
      key: ['text', text(1, 64)],
      value: ['text', text(0, 1000)],
      updated_at: ['bigint', whole(0)],
    },
  },
}

export const isSyncTable = (name: string): name is SyncTable => Object.hasOwn(TABLES, name)

/**
 * The account's rows changed at or after `since`, oldest change first. To get the
 * next page, pass the last row's time and key as `since` and `after`.
 */
export async function pullRows(
  query: Query,
  userId: string,
  name: SyncTable,
  since: string | null,
  after: string | null,
): Promise<{ rows: RemoteRow[]; more: boolean }> {
  if (since !== null && Number.isNaN(Date.parse(since))) throw new HttpError('"since" is not a time.', 400)
  const { key, columns } = TABLES[name]
  const selected = Object.entries(columns).map(([column, [type]]) =>
    type === 'date' ? `"${column}"::text as "${column}"` : `"${column}"`,
  )
  // Kept to the millisecond, so a browser can hand the time back exactly.
  selected.push(`to_char(server_updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as server_updated_at`)

  const params: unknown[] = [userId]
  let where = 'user_id = $1::uuid'
  if (since !== null && after !== null) {
    params.push(since, after)
    where += ` and (${name}.server_updated_at, ${name}."${key}") > ($2::timestamptz, $3)`
  } else if (since !== null) {
    params.push(since)
    where += ` and ${name}.server_updated_at >= $2::timestamptz`
  }
  params.push(PAGE + 1)

  const rows = await query(
    `select ${selected.join(', ')} from ${name} where ${where}
     order by ${name}.server_updated_at, ${name}."${key}" limit $${params.length}`,
    params,
  )
  return { rows: rows.slice(0, PAGE) as RemoteRow[], more: rows.length > PAGE }
}

/** Adds or updates the account's rows. The database keeps whichever copy of a row is newest. */
export async function pushRows(query: Query, userId: string, name: SyncTable, rows: unknown): Promise<void> {
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > UPLOAD_LIMIT) {
    throw new HttpError(`Send between 1 and ${UPLOAD_LIMIT} rows.`, 400)
  }
  const { key, columns } = TABLES[name]
  const names = Object.keys(columns)

  // One statement cannot change a row twice, so only the newest copy of each is kept.
  const latest = new Map<unknown, Record<string, unknown>>()
  for (const row of rows as Record<string, unknown>[]) {
    const bad = names.find((column) => !columns[column][1](row?.[column]))
    if (bad) throw new HttpError(`A row in ${name} has a "${bad}" that cannot be saved.`, 422)
    const clean = Object.fromEntries(names.map((column) => [column, row[column]]))
    const seen = latest.get(clean[key])
    if (!seen || (seen.updated_at as number) <= (clean.updated_at as number)) latest.set(clean[key], clean)
  }

  const record = names.map((c) => `"${c}" ${columns[c][0] === 'date' ? 'text' : columns[c][0]}`).join(', ')
  const values = names.map((c) => (columns[c][0] === 'date' ? `r."${c}"::date` : `r."${c}"`)).join(', ')
  const updates = names.filter((c) => c !== key).map((c) => `"${c}" = excluded."${c}"`)
  await query(
    `insert into ${name} (user_id, ${names.map((c) => `"${c}"`).join(', ')})
     select $1::uuid, ${values} from jsonb_to_recordset($2::jsonb) as r(${record})
     on conflict (user_id, "${key}") do update set ${updates.join(', ')}`,
    [userId, JSON.stringify([...latest.values()])],
  )
}

/** Removes the account. Its sessions, password and every row of its data go with it. */
export async function deleteAccount(query: Query, userId: string): Promise<void> {
  await query('delete from neon_auth."user" where id = $1::uuid', [userId])
}
