// Runs the setup script on a real Postgres engine (in memory), to check the
// security rules before it ever touches a Supabase project.

import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { CODECS, type RemoteRow, type SyncTable } from '../src/lib/sync/rows'

const script = readFileSync(new URL('./migrations/20261224000000_expense_tracker.sql', import.meta.url), 'utf8')

// The parts of Supabase the script relies on, including its habit of granting everything by default.
const SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`

const ALICE = '00000000-0000-0000-0000-00000000000a'
const BOB = '00000000-0000-0000-0000-00000000000b'

const db = new PGlite()

beforeAll(async () => {
  await db.exec(SUPABASE)
  await db.exec(script)
  await db.exec(script) // safe to run twice
  await db.query('insert into auth.users (id) values ($1), ($2)', [ALICE, BOB])
}, 60_000) // the in-memory database is slow to start the first time

async function actingAs<T>(user: string | null, work: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}`)
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  try {
    return await work()
  } finally {
    await db.exec('reset role')
  }
}

/** The same insert-or-update the app's upload performs. */
function upload(name: SyncTable, row: RemoteRow) {
  const { table, key } = CODECS[name]
  const columns = Object.keys(row)
  const updates = columns.filter((c) => c !== key).map((c) => `${c} = excluded.${c}`)
  return db.query(
    `insert into ${table} (${columns.join(', ')}) values (${columns.map((_, i) => `$${i + 1}`).join(', ')})
     on conflict (user_id, ${key}) do update set ${updates.join(', ')}`,
    Object.values(row),
  )
}

const expense = (changes: { id?: string; note?: string; updatedAt?: number } = {}) =>
  CODECS.expenses.toRemote({
    id: 'e1',
    amount: 99_50,
    categoryId: 'food',
    date: '2026-12-24',
    note: 'Lunch',
    paymentMethod: 'upi',
    createdAt: 1_798_100_000_000,
    updatedAt: 1_798_100_000_000,
    dirty: 1,
    deleted: false,
    ...changes,
  })

const notes = async () => (await db.query<{ note: string }>('select note from et_expenses')).rows.map((r) => r.note)

describe('setup script', () => {
  it('accepts the rows the app sends', async () => {
    await actingAs(ALICE, async () => {
      await upload('expenses', expense())
      await upload(
        'categories',
        CODECS.categories.toRemote({
          id: 'food', name: 'Food', icon: '🍔', budget: 500000, fixed: false, position: 1_798_100_000_000,
          updatedAt: 5, dirty: 1, deleted: false,
        }),
      )
      await upload('settings', CODECS.settings.toRemote({ key: 'currency', value: 'INR', updatedAt: 5 }))

      const { rows } = await db.query<Record<string, unknown>>('select * from et_expenses')
      expect(CODECS.expenses.fromRemote({ ...rows[0], date: '2026-12-24' } as never).amount).toBe(99_50)
      expect(rows[0].user_id).toBe(ALICE)
    })
  })

  it('shows each person only their own rows', async () => {
    await actingAs(BOB, async () => {
      expect(await notes()).toEqual([])
      await upload('expenses', expense({ note: 'Bob lunch' })) // same id, different account
      expect(await notes()).toEqual(['Bob lunch'])
    })
    await actingAs(ALICE, async () => expect(await notes()).toEqual(['Lunch']))
  })

  it('does not let anyone write into another account', async () => {
    await actingAs(BOB, async () => {
      await expect(upload('expenses', { ...expense({ id: 'e2' }), user_id: ALICE })).rejects.toThrow(/row-level security/)
      await db.query(`update et_expenses set note = 'changed by Bob' where user_id = $1`, [ALICE])
    })
    await actingAs(ALICE, async () => expect(await notes()).toEqual(['Lunch']))
  })

  it('gives signed-out visitors nothing', async () => {
    await actingAs(null, async () => {
      await expect(db.query('select * from et_expenses')).rejects.toThrow(/permission denied/)
      await expect(upload('expenses', expense({ id: 'e3' }))).rejects.toThrow(/permission denied/)
    })
  })

  it('keeps the newest change', async () => {
    await actingAs(ALICE, async () => {
      await upload('expenses', expense({ note: 'older', updatedAt: 1_798_000_000_000 }))
      expect(await notes()).toEqual(['Lunch'])
      await upload('expenses', expense({ note: 'newer', updatedAt: 1_798_200_000_000 }))
      expect(await notes()).toEqual(['newer'])
    })
  })

  it('limits how much one field can hold', async () => {
    await actingAs(ALICE, async () => {
      await expect(upload('expenses', { ...expense({ id: 'e4' }), category_id: 'x'.repeat(65) })).rejects.toThrow(
        /check constraint/,
      )
    })
  })

  it('does not allow rows to be erased', async () => {
    await actingAs(ALICE, async () => {
      await expect(db.query('delete from et_expenses')).rejects.toThrow(/permission denied/)
    })
  })
})
