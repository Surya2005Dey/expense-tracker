import { writeSummary } from '../../../lib/ai/claude'
import { AiError, checkAccess, errorResponse, readJson } from '../../../lib/ai/server'
import type { SummaryRequest } from '../../../lib/ai/types'

export const maxDuration = 60

export async function POST(request: Request) {
  try {
    const access = await checkAccess(request)
    if (!access.ok) return Response.json({ error: access.message }, { status: access.status })

    const data = (await readJson(request, 20_000)) as Partial<SummaryRequest> | null
    if (typeof data?.spent !== 'number' || !Array.isArray(data.categories)) {
      throw new AiError('There is nothing to summarise.', 400)
    }
    return Response.json({ summary: await writeSummary(data as SummaryRequest) })
  } catch (error) {
    return errorResponse(error)
  }
}
