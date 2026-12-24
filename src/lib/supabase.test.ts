// Someone must not be able to sign this device into their account with a link.

import { createClient } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AUTH_OPTIONS } from './supabase'

afterEach(() => vi.unstubAllGlobals())

async function sessionAfterOpening(address: string, options: object) {
  const store = new Map<string, string>()
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  }
  vi.stubGlobal('window', {
    location: new URL(address),
    history: { state: null, replaceState() {} },
    addEventListener() {},
    removeEventListener() {},
  })
  vi.stubGlobal('document', { visibilityState: 'visible' })
  const client = createClient('https://project.example', 'publishable-key', {
    auth: { ...options, storage, autoRefreshToken: false },
    global: { fetch: async () => Response.json({ id: 'attacker', email: 'attacker@example.com' }) },
  })
  return (await client.auth.getSession()).data.session
}

const link = 'https://app.example/settings#access_token=x.y.z&refresh_token=r&expires_in=3600&token_type=bearer'

describe('a link that carries someone else’s session', () => {
  it('would sign the device in with the library’s defaults', async () => {
    expect((await sessionAfterOpening(link, {}))?.user.id).toBe('attacker')
  })

  it('is ignored with the app’s settings', async () => {
    expect(await sessionAfterOpening(link, AUTH_OPTIONS)).toBeNull()
  })
})
