// Browser side of the AI routes. A signed-in session travels in the cookie.

import type { AiStatus, ReceiptReading, ReceiptRequest, SummaryRequest } from './types'

async function send<T>(path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('Could not reach the server. Are you offline?')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || data === null) throw new Error(data?.error ?? 'Something went wrong. Try again.')
  return data as T
}

export const aiStatus = () => send<AiStatus>('/api/ai-status')

export const requestSummary = async (data: SummaryRequest) =>
  (await send<{ summary: string }>('/api/summary', data)).summary

export const requestReceipt = (data: ReceiptRequest) => send<ReceiptReading>('/api/receipt', data)
