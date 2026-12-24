// The browser's connection to Supabase. Sync is optional: without these two
// settings (see .env.example) the app keeps everything on this device.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

export const syncConfigured = Boolean(url && key)

let client: SupabaseClient | undefined

export function getSupabase(): SupabaseClient | null {
  if (!url || !key || typeof window === 'undefined') return null
  client ??= createClient(url, key)
  return client
}
