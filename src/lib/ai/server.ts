// Server only: who may use the AI features, and how to reach Claude. The API key
// is read from the server's environment and never sent to the browser.

import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'
import type { AiStatus } from './types'

export const MODEL = 'claude-opus-5-6'

/** If the model declines a request, the API retries it on a recommended model. */
export const FALLBACK = { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const }

/** A problem worth showing to the person as it is. */
export class AiError extends Error {
  status: number
  constructor(message: string, status = 502) {
    super(message)
    this.status = status
  }
}

export type Access = { ok: true } | { ok: false; status: number; message: string }

async function signedInEmail(token: string): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return null
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data } = await supabase.auth.getUser(token)
  return data.user?.email ?? null
}

/**
 * localhost or a bare IP address. Any other name could belong to a website that
 * has pointed it at this computer (DNS rebinding) to pass as this app.
 */
function isLocalName(host: string): boolean {
  const name = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0]
  return /^(localhost|.+\.localhost|\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:.]+\])$/i.test(name)
}

/**
 * On your own computer anyone using the app may use AI. On a public website each
 * request costs the owner money, so only signed-in, listed emails get through.
 */
export async function checkAccess(
  request: Request,
  env: Record<string, string | undefined> = process.env,
  emailFor: (token: string) => Promise<string | null> = signedInEmail,
): Promise<Access> {
  // Another website must not be able to spend your credits through your browser.
  if (request.headers.get('sec-fetch-site') === 'cross-site') return { ok: false, status: 403, message: 'Not allowed.' }
  if (env.NODE_ENV !== 'production' || env.AI_ALLOW_ANONYMOUS === 'true') {
    const host = request.headers.get('host')
    if (host && !isLocalName(host)) {
      return { ok: false, status: 403, message: 'Open the app at http://localhost to use AI here.' }
    }
    return { ok: true }
  }

  const allowed = (env.AI_ALLOWED_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
  if (allowed.length === 0 || !env.NEXT_PUBLIC_SUPABASE_URL) {
    return { ok: false, status: 403, message: 'AI is off here. The owner needs to set up sign-in and AI_ALLOWED_EMAILS.' }
  }

  const token = request.headers.get('authorization')?.replace(/^Bearer /, '')
  const email = token ? await emailFor(token) : null
  if (!email) return { ok: false, status: 401, message: 'Sign in (in Settings) to use AI features.' }
  if (!allowed.includes(email.toLowerCase())) {
    return { ok: false, status: 403, message: 'This account is not allowed to use AI features.' }
  }
  return { ok: true }
}

/** Reads a small JSON body. Requiring the JSON content type also blocks plain cross-site form posts. */
export async function readJson(request: Request, limit: number): Promise<unknown> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new AiError('Send JSON.', 415)
  const text = await request.text()
  if (text.length > limit) throw new AiError('That is too large.', 413)
  try {
    return JSON.parse(text)
  } catch {
    throw new AiError('Send JSON.', 400)
  }
}

export function describeError(error: unknown): { status: number; message: string } {
  if (error instanceof AiError) return { status: error.status, message: error.message }
  if (error instanceof Anthropic.CredentialsError) {
    return { status: 503, message: 'AI is not set up. Run "ant auth login" or add ANTHROPIC_API_KEY to .env.local, then restart the app.' }
  }
  if (error instanceof Anthropic.AuthenticationError) return { status: 503, message: 'The API key was not accepted.' }
  if (error instanceof Anthropic.RateLimitError) return { status: 429, message: 'Too many requests. Try again in a minute.' }
  if (error instanceof Anthropic.APIConnectionError) return { status: 502, message: 'Could not reach Claude. Try again.' }
  if (error instanceof Anthropic.APIError) return { status: 502, message: `Claude returned an error (${error.status}).` }
  return { status: 500, message: 'Something went wrong.' }
}

export function errorResponse(error: unknown): Response {
  const { status, message } = describeError(error)
  if (status === 500) console.error(error)
  return Response.json({ error: message }, { status })
}

let lastCheck: { at: number; status: AiStatus } | undefined

/** Whether the key works, without spending anything: looking up a model is free. */
export async function modelStatus(client: Anthropic = new Anthropic()): Promise<AiStatus> {
  if (lastCheck && Date.now() - lastCheck.at < 10 * 60_000) return lastCheck.status
  let status: AiStatus
  try {
    await client.models.retrieve(MODEL)
    status = { available: true }
  } catch (error) {
    status = { available: false, message: describeError(error).message }
    // A network hiccup should not switch the feature off for ten minutes.
    if (error instanceof Anthropic.APIConnectionError) return status
  }
  lastCheck = { at: Date.now(), status }
  return status
}
