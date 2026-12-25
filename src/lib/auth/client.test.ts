// Runs the real Neon Auth browser library against a stand-in server, because the
// sign-in screens depend on how it reports failures.

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

let client: typeof import('./client')

/** What Neon Auth answers with; the library turns some of these into thrown errors. */
function answer(status: number, body: object) {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(body, { status })))
}

beforeAll(async () => {
  vi.stubGlobal('window', { location: new URL('http://localhost:3210/'), addEventListener() {}, removeEventListener() {} })
  client = await import('./client')
})

afterEach(() => vi.mocked(fetch).mockReset?.())

const signIn = () => client.attempt(client.authClient.signIn.email({ email: 'a@example.com', password: 'whatever-1' }))

describe('when Neon Auth refuses', () => {
  it('keeps its code, so an unconfirmed email opens the code step', async () => {
    answer(403, { code: 'EMAIL_NOT_VERIFIED', message: 'Email not verified' })
    expect((await signIn()).error).toMatchObject({ code: 'EMAIL_NOT_VERIFIED' })
  })

  it.each([
    [401, 'INVALID_EMAIL_OR_PASSWORD', 'That email or password is not right.'],
    [400, 'INVALID_OTP', 'That code is not right. Check it, or send a new one.'],
    [400, 'INVALID_PASSWORD', 'Your current password is not right.'],
  ])('explains a %i %s in plain words', async (status, code, words) => {
    answer(status, { code, message: 'x' })
    expect(client.problemFrom((await signIn()).error)).toBe(words)
  })

  it('asks to wait after too many tries', async () => {
    answer(429, { message: 'Too many requests' })
    expect(client.problemFrom((await signIn()).error)).toMatch(/Wait a minute/)
  })
})
