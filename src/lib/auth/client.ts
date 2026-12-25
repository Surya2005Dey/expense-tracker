// The browser's side of sign-in. It talks to this site's /api/auth, which passes
// requests on to Neon Auth.

import './random-id' // must load before the library below
import { createAuthClient } from '@neon/auth/next'

export const authClient = createAuthClient()

export interface AuthProblem {
  /** Better Auth's own code, such as EMAIL_NOT_VERIFIED. */
  code?: string
  status?: number
  message?: string
}

/**
 * The Neon client throws some failures, with its own codes, and returns others.
 * This always returns them, keeping the code Neon Auth sent.
 */
export async function attempt<T>(call: Promise<{ data?: T | null; error?: unknown }>): Promise<{ data: T | null; error: AuthProblem | null }> {
  try {
    const { data, error } = await call
    return { data: data ?? null, error: error ? asProblem(error) : null }
  } catch (error) {
    return { data: null, error: asProblem(error) }
  }
}

export function asProblem(thrown: unknown): AuthProblem {
  const { code, status, message, error: body } = (thrown ?? {}) as AuthProblem & { error?: AuthProblem }
  return { code: body?.code ?? code, status: status ?? body?.status, message: body?.message ?? message }
}

/** Clearer words for Neon Auth's error codes. */
const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'That email or password is not right.',
  INVALID_OTP: 'That code is not right. Check it, or send a new one.',
  OTP_EXPIRED: 'That code has expired. Send a new one.',
  TOO_MANY_ATTEMPTS: 'Too many wrong tries. Send a new code.',
  INVALID_PASSWORD: 'Your current password is not right.',
  PASSWORD_TOO_SHORT: 'Use at least 8 characters.',
  PASSWORD_TOO_LONG: 'That password is too long.',
  USER_ALREADY_EXISTS: 'That email already has an account. Sign in instead.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'That email already has an account. Sign in instead.',
  INVALID_ORIGIN: 'Signing in is not allowed from this web address.',
}

/** What to tell the person when a sign-in request fails. */
export function problemFrom(error: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (globalThis.navigator?.onLine === false) return 'You are offline. Connect to the internet and try again.'
  const { code, message, status } = asProblem(error)
  if (status === 429) return 'Too many tries. Wait a minute, then try again.'
  // A request that got no answer at all: the browser's own words help nobody.
  if (error instanceof TypeError) return 'Could not reach the server. Check your connection.'
  return (code && MESSAGES[code]) || message || fallback
}
