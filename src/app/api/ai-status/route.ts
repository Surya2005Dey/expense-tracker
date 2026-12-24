import { checkAccess, modelStatus } from '../../../lib/ai/server'

/** Whether to show the AI buttons. Costs nothing. */
export async function GET(request: Request) {
  const access = await checkAccess(request)
  if (!access.ok) return Response.json({ available: false, message: access.message })
  return Response.json(await modelStatus())
}
