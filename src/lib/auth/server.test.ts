// Telling "signed out" apart from "could not check".

import { beforeAll, describe, expect, it, vi } from 'vitest'

const getSession = vi.hoisted(() => vi.fn())
vi.mock('@neon/auth/next/server', () => ({ createNeonAuth: () => ({ getSession }) }))

let currentAccount: typeof import('./server').currentAccount

beforeAll(async () => {
  vi.stubEnv('NEON_AUTH_BASE_URL', 'https://auth.example')
  vi.stubEnv('NEON_AUTH_COOKIE_SECRET', 'a'.repeat(32))
  ;({ currentAccount } = await import('./server'))
})

describe('the signed-in account', () => {
  it('is read from the session, with whether the address is confirmed', async () => {
    getSession.mockResolvedValue({ data: { user: { id: 'u1', email: 'a@example.com', emailVerified: true, name: 'A' } } })
    expect(await currentAccount()).toEqual({ id: 'u1', email: 'a@example.com', emailVerified: true, name: 'A' })
  })

  it.each([
    ['no session', { data: null, error: null }],
    ['an ended session', { data: null, error: { status: 401 } }],
  ])('is nobody with %s', async (_what, answer) => {
    getSession.mockResolvedValue(answer)
    expect(await currentAccount()).toBeNull()
  })

  it.each([429, 500, undefined])('is unknown, not signed out, when the service answers %s', async (status) => {
    getSession.mockResolvedValue({ data: null, error: { status } })
    await expect(currentAccount()).rejects.toMatchObject({ status: 503 })
  })
})
