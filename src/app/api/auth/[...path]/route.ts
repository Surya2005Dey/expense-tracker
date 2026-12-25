// Passes sign-up, sign-in and sign-out requests on to Neon Auth and keeps the
// session cookie on this site.

import { getAuth } from '../../../../lib/auth/server'

type Context = { params: Promise<{ path: string[] }> }
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'

const forward = (method: Method) => (request: Request, context: Context) => {
  const auth = getAuth()
  if (!auth) return Response.json({ message: 'Accounts are not set up on this copy.' }, { status: 503 })
  return auth.handler()[method](request, context)
}

export const GET = forward('GET')
export const POST = forward('POST')
export const PUT = forward('PUT')
export const DELETE = forward('DELETE')
export const PATCH = forward('PATCH')
