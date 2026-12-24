// The browser's connection to Supabase. Sync is optional: without these two
// settings (see .env.example) the app keeps everything on this device.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

export const syncConfigured = Boolean(url && key)

// With PKCE, a link carrying someone else's session ("#access_token=…") is not accepted, so nobody can
// sign this device into their own account and receive what it holds.
export const AUTH_OPTIONS = { flowType: 'pkce' } as const

let client: SupabaseClient | undefined

export function getSupabase(): SupabaseClient | null {
  if (!url || !key || typeof window === 'undefined') return null
  client ??= createClient(url, key, { auth: AUTH_OPTIONS })
  return client
}
