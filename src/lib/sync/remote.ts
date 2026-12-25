// The server side of sync: the app's own API, which reads and writes only the
// signed-in account's rows.

import { CODECS, RejectedRowsError, type RemoteRow, type RemoteStore } from './rows'

/** The session has ended, so the person needs to sign in again. */
export class SignedOutError extends Error {}

export function apiRemote(userId: string, send: typeof fetch = (input, init) => fetch(input, init)): RemoteStore {
  async function call(path: string, body?: unknown): Promise<unknown> {
    const response = await send(path, {
      method: body === undefined ? 'GET' : 'POST',
      // The server refuses the request if the session belongs to a different account than this data.
      headers: { 'x-account': userId, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = (await response.json().catch(() => null)) as { error?: string } | null
    if (response.ok && data) return data
    const message = data?.error ?? 'Sync failed. Try again.'
    if (response.status === 401) throw new SignedOutError(message)
    // The rows themselves were refused: sending them again unchanged will not help.
    if (response.status === 422) throw new RejectedRowsError(message)
    throw new Error(message)
  }

  return {
    async pull(name, since) {
      const { key } = CODECS[name]
      const rows = new Map<string, RemoteRow>()
      let from = since
      let after: string | null = null
      for (;;) {
        const query = new URLSearchParams()
        if (from) query.set('since', from)
        if (after !== null) query.set('after', after)
        const page = (await call(`/api/data/${name}?${query}`)) as { rows: RemoteRow[]; more: boolean }
        for (const row of page.rows) rows.set(String(row[key]), row)
        const last = page.rows.at(-1)
        if (!page.more || !last) return [...rows.values()]
        // The next page starts just after the last row received.
        from = last.server_updated_at!
        after = String(last[key])
      }
    },

    async push(name, rows) {
      await call(`/api/data/${name}`, { rows })
    },
  }
}
