// The server side of sync, using Supabase. Row level security limits every
// request to the signed-in person's rows.

import type { SupabaseClient } from '@supabase/supabase-js'
import { CODECS, RejectedRowsError, type RemoteRow, type RemoteStore } from './rows'

/** Supabase returns at most 1000 rows per request by default, and a project can set it lower. */
const PAGE = 1000

export function supabaseRemote(client: SupabaseClient, userId: string): RemoteStore {
  return {
    async pull(name, since) {
      const { table, key } = CODECS[name]
      const rows = new Map<string, RemoteRow>()
      let from = since
      let offset = 0
      for (;;) {
        let query = client
          .from(table)
          .select('*', { count: 'exact' })
          .eq('user_id', userId)
          .order('server_updated_at')
          .order(key)
          .range(offset, offset + PAGE - 1)
        if (from) query = query.gte('server_updated_at', from)
        const { data, error, count } = await query
        if (error) throw new Error(error.message)
        const page = data as RemoteRow[]
        for (const row of page) rows.set(String(row[key]), row)
        // `count` is every row that matches. A short page means the project sends fewer than asked for.
        if (page.length === 0 || offset + page.length >= (count ?? Infinity)) return [...rows.values()]
        // The next request starts at the last row's time, past the rows of that time already read.
        const last = page.at(-1)!.server_updated_at!
        offset = (last === from ? offset : 0) + page.filter((row) => row.server_updated_at === last).length
        from = last
      }
    },

    async push(name, rows) {
      const { table, key } = CODECS[name]
      const { error } = await client
        .from(table)
        .upsert(
          rows.map((row) => ({ ...row, user_id: userId })),
          { onConflict: `user_id,${key}` },
        )
      if (!error) return
      // Postgres class 22 is bad data and 23 a broken rule: these rows would be refused again.
      throw /^2[23]/.test(error.code) ? new RejectedRowsError(error.message) : new Error(error.message)
    },
  }
}
