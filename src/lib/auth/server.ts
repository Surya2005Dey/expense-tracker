// Server only: Neon Auth. It is created on first use, so the app also builds and
// runs without accounts (everything then stays on the device).

import { createNeonAuth, type NeonAuth } from '@neon/auth/next/server'
import { HttpError } from '../server/http'

let auth: NeonAuth | undefined

export function getAuth(): NeonAuth | null {
  const baseUrl = process.env.NEON_AUTH_BASE_URL
  const secret = process.env.NEON_AUTH_COOKIE_SECRET
  if (!baseUrl || !secret) return null
  // Sessions are re-checked every minute, so signing out other devices takes effect quickly.
  return (auth ??= createNeonAuth({ baseUrl, cookies: { secret, sessionDataTtl: 60 } }))
}

export interface Account {
  id: string
  email: string
  emailVerified: boolean
  name: string
}

/** The signed-in account, or null when nobody is signed in. */
export async function currentAccount(): Promise<Account | null> {
  const neonAuth = getAuth()
  if (!neonAuth) return null
  const { data, error } = await neonAuth.getSession()
  // An outage or a rate limit is not the same as being signed out: the app keeps working and tries again.
  if (error && error.status !== 401) throw new HttpError('Could not check your sign-in. Try again.', 503)
  const user = data?.user
  return user ? { id: user.id, email: user.email, emailVerified: Boolean(user.emailVerified), name: user.name ?? '' } : null
}
