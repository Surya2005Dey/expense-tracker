// Server only: what the API routes share.

/** A problem whose message is safe to show to the person. */
export class HttpError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/** Other websites must not be able to act as you through your browser. */
export function refuseOtherSites(request: Request): void {
  if (request.headers.get('sec-fetch-site') === 'cross-site') throw new HttpError('Not allowed.', 403)
}

/** Reads a small JSON body. Requiring the JSON content type also blocks plain cross-site form posts. */
export async function readJson(request: Request, limit: number): Promise<unknown> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new HttpError('Send JSON.', 415)
  const text = await request.text()
  if (text.length > limit) throw new HttpError('That is too large.', 413)
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError('Send JSON.', 400)
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status })
  // Postgres class 22 is bad data and 23 a broken rule: these rows would be refused again.
  const code = (error as { code?: unknown } | null)?.code
  if (typeof code === 'string' && /^2[23]/.test(code)) {
    return Response.json({ error: 'The database refused these rows.' }, { status: 422 })
  }
  console.error(error)
  return Response.json({ error: 'Something went wrong. Try again.' }, { status: 500 })
}
