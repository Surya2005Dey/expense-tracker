import { readReceipt } from '../../../lib/ai/claude'
import { AiError, checkAccess, errorResponse, readJson } from '../../../lib/ai/server'
import type { ReceiptRequest } from '../../../lib/ai/types'

export const maxDuration = 60

function isReceiptRequest(value: unknown): value is ReceiptRequest {
  const data = value as Partial<ReceiptRequest> | null
  return (
    typeof data?.image === 'string' &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(data.image) &&
    typeof data.today === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(data.today) &&
    typeof data.currency === 'string' &&
    Array.isArray(data.categories) &&
    data.categories.length > 0 &&
    data.categories.length <= 60 &&
    data.categories.every((name) => typeof name === 'string')
  )
}

export async function POST(request: Request) {
  try {
    const access = await checkAccess(request)
    if (!access.ok) return Response.json({ error: access.message }, { status: access.status })

    // The browser shrinks photos to well under this before sending.
    const data = await readJson(request, 4_000_000)
    if (!isReceiptRequest(data)) throw new AiError('That photo could not be sent. Try another.', 400)
    return Response.json(await readReceipt(data))
  } catch (error) {
    return errorResponse(error)
  }
}
