// The server side of sync, using Supabase. Row level security limits every
// request to the signed-in person's rows.

import type { SupabaseClient } from '@supabase/supabase-js'
import { CODECS, type RemoteRow, type RemoteStore } from './rows'

/** Supabase returns at most 1000 rows per request by default. */
const PAGE = 1000

export function supabaseRemote(client: SupabaseClient, userId: string): RemoteStore {
  return {
    async pull(name, since) {
      const { table, key } = CODECS[name]
      const rows: RemoteRow[] = []
      let from = since
      for (;;) {
        let query = client.from(table).select('*').eq('user_id', userId).order('server_updated_at').order(key).limit(PAGE)
        if (from) query = query.gte('server_updated_at', from)
        const { data, error } = await query
        if (error) throw new Error(error.message)
        rows.push(...(data as RemoteRow[]))
        const last = (data as RemoteRow[]).at(-1)?.server_updated_at
        // The next page starts at the last row's time; re-reading that row is harmless.
        if (data.length < PAGE || !last || last === from) return rows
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
      if (error) throw new Error(error.message)
    },
  }
}
