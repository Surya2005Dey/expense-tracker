// Browser side of the AI routes. `token` is the signed-in person's Supabase token.

import type { AiStatus, ReceiptReading, ReceiptRequest, SummaryRequest } from './types'

async function send<T>(path: string, token: string | undefined, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('Could not reach the server. Are you offline?')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || data === null) throw new Error(data?.error ?? 'Something went wrong. Try again.')
  return data as T
}

export const aiStatus = (token?: string) => send<AiStatus>('/api/ai-status', token)

export const requestSummary = async (data: SummaryRequest, token?: string) =>
  (await send<{ summary: string }>('/api/summary', token, data)).summary

export const requestReceipt = (data: ReceiptRequest, token?: string) =>
  send<ReceiptReading>('/api/receipt', token, data)
