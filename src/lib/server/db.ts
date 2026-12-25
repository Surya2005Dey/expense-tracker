// Server only: the connection to Neon.

import { neon } from '@neondatabase/serverless'
import type { Query } from './store'

export function getQuery(): Query | null {
  const url = process.env.DATABASE_URL
  if (!url) return null
  const sql = neon(url)
  return async (text, params) => (await sql.query(text, params)) as Record<string, unknown>[]
}
