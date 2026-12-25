// What the browser sends to the sync API, checked with a stand-in server.

import { describe, expect, it } from 'vitest'
import { apiRemote, SignedOutError } from './remote'
import { CODECS, RejectedRowsError } from './rows'

function connect(answer: (url: URL, init: RequestInit) => Response) {
  const calls: { url: URL; init: RequestInit }[] = []
  const remote = apiRemote('user-1', async (input, init = {}) => {
    const url = new URL(String(input), 'http://localhost')
    calls.push({ url, init })
    return answer(url, init)
  })
  return { remote, calls }
}

describe('downloading', () => {
  it('asks for the next page from where the last one ended', async () => {
    const pages = [
      { rows: [{ id: 'a', server_updated_at: '2026-12-01T00:00:00.001Z' }], more: true },
      { rows: [{ id: 'b', server_updated_at: '2026-12-01T00:00:00.001Z' }], more: false },
    ]
    const { remote, calls } = connect(() => Response.json(pages.shift()))
    const rows = await remote.pull('expenses', null)
    expect(rows.map((r) => r.id)).toEqual(['a', 'b'])
    expect(calls.map((c) => c.url.pathname + c.url.search)).toEqual([
      '/api/data/expenses',
      '/api/data/expenses?since=2026-12-01T00%3A00%3A00.001Z&after=a',
    ])
    expect(calls[0].init.headers).toEqual({ 'x-account': 'user-1' })
  })
})

describe('uploading', () => {
  const row = CODECS.settings.toRemote({ key: 'currency', value: 'INR', updatedAt: 5 })

  it('posts the rows as JSON', async () => {
    const { remote, calls } = connect(() => Response.json({ ok: true }))
    await remote.push('settings', [row])
    expect(calls[0].init.method).toBe('POST')
    expect(calls[0].init.headers).toEqual({ 'x-account': 'user-1', 'content-type': 'application/json' })
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ rows: [row] })
  })

  it('says when the database refused the rows themselves', async () => {
    const { remote } = connect(() => Response.json({ error: 'A row cannot be saved.' }, { status: 422 }))
    await expect(remote.push('settings', [row])).rejects.toBeInstanceOf(RejectedRowsError)
  })

  it('says when the session has ended', async () => {
    const { remote } = connect(() => Response.json({ error: 'Sign in to sync.' }, { status: 401 }))
    await expect(remote.push('settings', [row])).rejects.toBeInstanceOf(SignedOutError)
  })

  it.each([
    ['a server error', Response.json({ error: 'Something went wrong. Try again.' }, { status: 500 })],
    ['a page that is not JSON', new Response('<html>', { status: 200 })],
  ])('reports %s as a problem worth retrying', async (_what, response) => {
    const { remote } = connect(() => response.clone())
    const problem = await remote.push('settings', [row]).catch((error: unknown) => error)
    expect(problem).toBeInstanceOf(Error)
    expect(problem).not.toBeInstanceOf(RejectedRowsError)
    expect(problem).not.toBeInstanceOf(SignedOutError)
  })

  it('leaves out characters the database cannot store', () => {
    const sent = CODECS.expenses.toRemote({
      id: 'e1', amount: 1, categoryId: 'food', date: '2026-12-01', note: 'a\u0000b\ud83c', paymentMethod: 'upi',
      createdAt: 1, updatedAt: 1, dirty: 1, deleted: false,
    })
    expect(sent.note).toBe('ab�')
  })
})
