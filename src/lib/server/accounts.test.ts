// Accounts end to end without any outside service: the real sync engine, the real
// API routes and the real SQL, on a Postgres that runs in memory. Only Neon Auth
// is replaced, by saying who is signed in.

import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDatabase } from '../../db'
import { readExpenses } from '../data'
import { stamp } from '../ids'
import { syncOnce } from '../sync/engine'
import { apiRemote, SignedOutError } from '../sync/remote'
import { CODECS, RejectedRowsError } from '../sync/rows'
import { PAGE, pullRows, pushRows, type Query } from './store'

const ALICE = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'

const pg = new PGlite()
const query: Query = async (text, params) => (await pg.query<Record<string, unknown>>(text, params)).rows

/** Who the stand-in for Neon Auth says is signed in, and their password. */
const session = vi.hoisted(() => ({ id: null as string | null, password: 'correct horse' }))

vi.mock('../auth/server', () => ({
  currentAccount: async () => (session.id ? { id: session.id, email: 'a@example.com', emailVerified: true, name: 'A' } : null),
  getAuth: () => ({
    signIn: {
      email: async ({ password }: { password: string }) =>
        password === session.password ? { error: null } : { error: { status: 401 } },
    },
  }),
}))
vi.mock('./db', () => ({ getQuery: () => query }))

const data = await import('../../app/api/data/[table]/route')
const account = await import('../../app/api/account/route')

/** Sends the app's requests straight to the route handlers. */
const send: typeof fetch = async (input, init) => {
  const url = new URL(String(input), 'http://localhost')
  const context = { params: Promise.resolve({ table: url.pathname.split('/').pop()! }) }
  const request = new Request(url, init)
  return request.method === 'POST' ? data.POST(request, context) : data.GET(request, context)
}

beforeAll(async () => {
  // The part of Neon Auth the tables point at.
  await pg.exec('create schema neon_auth; create table neon_auth."user" (id uuid primary key);')
  const script = readFileSync(new URL('../../../db/migrations/0001_accounts.sql', import.meta.url), 'utf8')
  await pg.exec(script)
  await pg.exec(script) // safe to run twice
}, 60_000) // the in-memory database is slow to start the first time

beforeEach(async () => {
  session.id = ALICE
  await pg.exec('delete from neon_auth."user"')
  await pg.query('insert into neon_auth."user" (id) values ($1), ($2)', [ALICE, BOB])
})

const lunch = { amount: 100_00, categoryId: 'food', date: '2026-12-20', note: 'Lunch', paymentMethod: 'upi' as const }

const row = (changes: Partial<ReturnType<typeof CODECS.expenses.toRemote>> = {}) => ({
  ...CODECS.expenses.toRemote({
    ...lunch, id: 'e1', createdAt: 1_798_100_000_000, updatedAt: 1_798_100_000_000, dirty: 1, deleted: false,
  }),
  ...changes,
})

let devices = 0
const device = () => createDatabase(`account-device-${++devices}`)
/** What adding, editing and deleting do to a device's database. */
type Device = ReturnType<typeof device>
let nextId = 0
async function addExpense(input: typeof lunch, database: Device) {
  const id = `x${++nextId}`
  await database.expenses.add({ ...input, id, createdAt: Date.now(), updatedAt: stamp(), dirty: 1, deleted: false })
  return id
}
const updateExpense = (id: string, changes: { note?: string; deleted?: boolean }, database: Device) =>
  database.expenses.update(id, { ...changes, updatedAt: stamp(), dirty: 1 })
const deleteExpense = (id: string, database: Device) => updateExpense(id, { deleted: true }, database)

const sync = (database: ReturnType<typeof device>, userId = ALICE) => syncOnce(apiRemote(userId, send), database)
const notes = async (database: ReturnType<typeof device>) => (await readExpenses(database)).map((e) => e.note).sort()

describe('sync through the API', () => {
  it('carries adds, edits and deletes between two devices of one account', async () => {
    const phone = device()
    const laptop = device()
    const id = await addExpense(lunch, phone)
    await addExpense({ ...lunch, note: 'Bus', amount: 25_00 }, phone)
    await sync(phone)
    await sync(laptop)
    expect(await notes(laptop)).toEqual(['Bus', 'Lunch'])
    expect((await readExpenses(laptop)).find((e) => e.id === id)).toMatchObject({ amount: 100_00, date: '2026-12-20' })

    await updateExpense(id, { note: 'Lunch with Sam' }, laptop)
    await sync(laptop)
    await sync(phone)
    expect(await notes(phone)).toEqual(['Bus', 'Lunch with Sam'])

    await deleteExpense(id, phone)
    await sync(phone)
    await sync(laptop)
    expect(await notes(laptop)).toEqual(['Bus'])
  })

  it('shows each account only its own rows', async () => {
    const phone = device()
    await addExpense(lunch, phone)
    await sync(phone)

    session.id = BOB
    const bobs = device()
    await sync(bobs, BOB)
    expect(await notes(bobs)).toEqual([])
    await addExpense({ ...lunch, note: 'Bob’s lunch' }, bobs)
    await sync(bobs, BOB)
    expect(await query('select count(*)::int as n from expenses where user_id = $1', [ALICE])).toEqual([{ n: 1 }])
  })

  it('refuses to put one account’s data into another', async () => {
    const phone = device()
    await addExpense(lunch, phone)
    session.id = BOB // the browser is signed in as Bob, the data is Alice's
    await expect(sync(phone, ALICE)).rejects.toThrow(/another account/)
    expect(await query('select count(*)::int as n from expenses', [])).toEqual([{ n: 0 }])
  })

  it('says when nobody is signed in', async () => {
    session.id = null
    await expect(sync(device())).rejects.toBeInstanceOf(SignedOutError)
  })
})

describe('what the database keeps', () => {
  it('keeps the newest change', async () => {
    await pushRows(query, ALICE, 'expenses', [row()])
    await pushRows(query, ALICE, 'expenses', [row({ note: 'older', updated_at: 1 })])
    expect((await pullRows(query, ALICE, 'expenses', null, null)).rows).toMatchObject([{ note: 'Lunch' }])
    await pushRows(query, ALICE, 'expenses', [row({ note: 'newer', updated_at: 1_798_200_000_000 })])
    expect((await pullRows(query, ALICE, 'expenses', null, null)).rows).toMatchObject([
      { note: 'newer', date: '2026-12-20', server_updated_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:]{8}\.\d{3}Z$/) },
    ])
  })

  it('takes the newest copy when one upload holds a row twice', async () => {
    await pushRows(query, ALICE, 'expenses', [row({ note: 'first', updated_at: 5 }), row({ note: 'second', updated_at: 9 })])
    expect((await pullRows(query, ALICE, 'expenses', null, null)).rows).toMatchObject([{ note: 'second' }])
  })

  it.each([
    ['a day that does not exist', { date: '2026-02-30' }],
    ['a negative amount', { amount: -5 }],
    ['half a paisa', { amount: 10.5 }],
    ['a note that is too long', { note: 'x'.repeat(201) }],
    ['a character Postgres cannot store', { note: 'a\u0000b' }],
    ['an unknown way of paying', { payment_method: 'gold' }],
    ['a missing field', { category_id: undefined }],
  ])('refuses %s', async (_what, changes) => {
    session.id = ALICE
    await expect(apiRemote(ALICE, send).push('expenses', [row(changes)])).rejects.toBeInstanceOf(RejectedRowsError)
  })

  it('accepts emoji and names at the limit', async () => {
    await pushRows(query, ALICE, 'expenses', [row({ note: '🍕'.repeat(200) })])
    await pushRows(query, ALICE, 'categories', [
      { id: 'food', name: 'F'.repeat(60), icon: '👨‍👩‍👧‍👦', budget: 0, fixed: false, position: 1, updated_at: 1, deleted: false },
    ])
    await pushRows(query, ALICE, 'settings', [{ key: 'currency', value: 'INR', updated_at: 1 }])
  })

  it('pages through more rows than one request returns', async () => {
    const all = Array.from({ length: PAGE + 200 }, (_, i) => row({ id: `e${String(i).padStart(5, '0')}` }))
    for (let start = 0; start < all.length; start += 500) {
      await pushRows(query, ALICE, 'expenses', all.slice(start, start + 500))
    }
    const rows = await apiRemote(ALICE, send).pull('expenses', null)
    expect(new Set(rows.map((r) => r.id)).size).toBe(PAGE + 200)
    expect(rows).toHaveLength(PAGE + 200)
  })

  it('does not accept a table it does not know', async () => {
    const response = await send('/api/data/neon_auth', { headers: { 'x-account': ALICE } })
    expect(response.status).toBe(404)
  })

  it('does not answer other websites', async () => {
    const response = await send('/api/data/expenses', { headers: { 'x-account': ALICE, 'sec-fetch-site': 'cross-site' } })
    expect(response.status).toBe(403)
  })
})

describe('deleting an account', () => {
  const remove = (body: unknown, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
    account.DELETE(new Request('http://localhost/api/account', { method: 'DELETE', headers, body: JSON.stringify(body) }))

  const count = async (userId: string) =>
    (await query('select count(*)::int as n from expenses where user_id = $1', [userId]))[0].n

  beforeEach(async () => {
    await pushRows(query, ALICE, 'expenses', [row()])
    await pushRows(query, BOB, 'expenses', [row()])
  })

  it('needs the password', async () => {
    expect((await remove({})).status).toBe(400)
    expect((await remove({ password: 'wrong' })).status).toBe(403)
    expect(await count(ALICE)).toBe(1)
  })

  it('removes the account and its data, and nobody else’s', async () => {
    expect((await remove({ password: session.password })).status).toBe(200)
    expect(await count(ALICE)).toBe(0)
    expect(await count(BOB)).toBe(1)
    expect(await query('select id from neon_auth."user"', [])).toEqual([{ id: BOB }])
  })

  it('refuses other websites and plain form posts', async () => {
    const password = session.password
    expect((await remove({ password }, { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await remove({ password }, { 'content-type': 'text/plain' })).status).toBe(415)
    expect(await count(ALICE)).toBe(1)
  })
})
