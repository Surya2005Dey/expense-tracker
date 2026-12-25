// Sync: GET downloads the signed-in account's changes, POST uploads this device's.

import { currentAccount } from '../../../../lib/auth/server'
import { getQuery } from '../../../../lib/server/db'
import { errorResponse, HttpError, readJson, refuseOtherSites } from '../../../../lib/server/http'
import { isSyncTable, pullRows, pushRows, type Query } from '../../../../lib/server/store'
import type { SyncTable } from '../../../../lib/sync/rows'

type Context = { params: Promise<{ table: string }> }
type Work = (input: { query: Query; userId: string; table: SyncTable }) => Promise<Response>

async function signedIn(request: Request, context: Context, work: Work): Promise<Response> {
  try {
    refuseOtherSites(request)
    const { table } = await context.params
    if (!isSyncTable(table)) throw new HttpError('There is no such table.', 404)
    const query = getQuery()
    if (!query) throw new HttpError('Accounts are not set up on this copy.', 503)
    const account = await currentAccount()
    if (!account) throw new HttpError('Sign in to sync.', 401)
    // The browser says whose data it holds, so one account's rows never go into another.
    if (request.headers.get('x-account') !== account.id) {
      throw new HttpError('This device is signed in to another account.', 409)
    }
    return await work({ query, userId: account.id, table })
  } catch (error) {
    return errorResponse(error)
  }
}

export const GET = (request: Request, context: Context) =>
  signedIn(request, context, async ({ query, userId, table }) => {
    const { searchParams } = new URL(request.url)
    const page = await pullRows(query, userId, table, searchParams.get('since'), searchParams.get('after'))
    return Response.json(page, { headers: { 'cache-control': 'no-store' } })
  })

export const POST = (request: Request, context: Context) =>
  signedIn(request, context, async ({ query, userId, table }) => {
    const body = (await readJson(request, 1_000_000)) as { rows?: unknown } | null
    await pushRows(query, userId, table, body?.rows)
    return Response.json({ ok: true })
  })
