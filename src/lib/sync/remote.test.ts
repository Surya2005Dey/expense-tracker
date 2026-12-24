// What is sent to Supabase, checked with a stand-in for its REST interface.

import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { supabaseRemote } from './remote'
import { CODECS, RejectedRowsError } from './rows'

function connect(answer: (url: URL, request: RequestInit) => Response) {
  const calls: URL[] = []
  const client = createClient('https://project.example', 'publishable-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, request = {}) => {
        const url = new URL(String(input))
        calls.push(url)
        return answer(url, request)
      },
    },
  })
  return { remote: supabaseRemote(client, 'user-1'), calls }
}

/** A table that hands out at most `perRequest` rows at a time, as a project's "Max rows" setting does. */
function table(count: number, perRequest: number) {
  const rows = Array.from({ length: count }, (_, i) => ({
    id: `e${String(i).padStart(5, '0')}`,
    server_updated_at: new Date(Date.UTC(2026, 11, 1) + i * 1000).toISOString(),
  }))
  return (url: URL) => {
    const since = url.searchParams.get('server_updated_at')?.replace('gte.', '')
    const matching = rows.filter((row) => !since || row.server_updated_at >= since)
    const page = matching.slice(0, Math.min(perRequest, Number(url.searchParams.get('limit'))))
    return Response.json(page, {
      headers: { 'content-range': `0-${page.length - 1}/${matching.length}` },
    })
  }
}

describe('downloading', () => {
  it.each([1000, 500])('reads every row when the server returns %i at a time', async (perRequest) => {
    const { remote } = connect(table(1200, perRequest))
    const rows = await remote.pull('expenses', null)
    expect(new Set(rows.map((row) => row.id)).size).toBe(1200)
    expect(rows).toHaveLength(1200)
  })

  it('asks only for this person’s rows, oldest change first', async () => {
    const { remote, calls } = connect(table(3, 1000))
    await remote.pull('expenses', '2026-12-01T00:00:01.000Z')
    expect(calls).toHaveLength(1)
    expect(calls[0].pathname).toBe('/rest/v1/et_expenses')
    expect(Object.fromEntries(calls[0].searchParams)).toMatchObject({
      user_id: 'eq.user-1',
      order: 'server_updated_at.asc,id.asc',
      limit: '1000',
      server_updated_at: 'gte.2026-12-01T00:00:01.000Z',
    })
  })
})

describe('uploading', () => {
  const row = CODECS.settings.toRemote({ key: 'currency', value: 'INR', updatedAt: 5 })

  it('says when the database refused the rows themselves', async () => {
    const { remote } = connect(() => Response.json({ code: '22P05', message: 'unsupported Unicode escape' }, { status: 400 }))
    await expect(remote.push('settings', [row])).rejects.toBeInstanceOf(RejectedRowsError)
  })

  it('does not say so when the problem is elsewhere', async () => {
    const { remote } = connect(() => Response.json({ code: 'PGRST301', message: 'JWT expired' }, { status: 401 }))
    const problem = await remote.push('settings', [row]).catch((error: unknown) => error)
    expect(problem).toBeInstanceOf(Error)
    expect(problem).not.toBeInstanceOf(RejectedRowsError)
  })

  it('leaves out characters the database cannot store', () => {
    const sent = CODECS.expenses.toRemote({
      id: 'e1', amount: 1, categoryId: 'food', date: '2026-12-01', note: 'a\u0000b\ud83c', paymentMethod: 'upi',
      createdAt: 1, updatedAt: 1, dirty: 1, deleted: false,
    })
    expect(sent.note).toBe('ab\ufffd')
  })
})
