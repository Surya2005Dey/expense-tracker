// Deleting the signed-in account and everything saved in it.

import { currentAccount, getAuth } from '../../../lib/auth/server'
import { getQuery } from '../../../lib/server/db'
import { errorResponse, HttpError, readJson, refuseOtherSites } from '../../../lib/server/http'
import { deleteAccount } from '../../../lib/server/store'

export async function DELETE(request: Request) {
  try {
    refuseOtherSites(request)
    const body = (await readJson(request, 2000)) as { password?: unknown } | null
    const auth = getAuth()
    const query = getQuery()
    if (!auth || !query) throw new HttpError('Accounts are not set up on this copy.', 503)
    const account = await currentAccount()
    if (!account) throw new HttpError('Sign in first.', 401)

    // Deleting cannot be undone, so the password is asked for again.
    if (typeof body?.password !== 'string' || !body.password) throw new HttpError('Enter your password.', 400)
    const { error } = await auth.signIn.email({ email: account.email, password: body.password })
    if (error) {
      if (error.status === 429) throw new HttpError('Too many tries. Wait a minute, then try again.', 429)
      throw new HttpError('That password is not right.', 403)
    }

    await deleteAccount(query, account.id)
    return Response.json({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}
