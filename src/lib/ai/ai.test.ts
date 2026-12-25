// These tests use a stand-in for Claude, so they cost nothing and need no key.

import type Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import { POST as receiptRoute } from '../../app/api/receipt/route'
import { POST as summaryRoute } from '../../app/api/summary/route'
import { DEFAULT_CATEGORIES } from '../categories'
import { readReceipt, writeSummary } from './claude'
import { checkAccess } from './server'
import { buildSummaryRequest } from './summary-data'
import type { ReceiptRequest, SummaryRequest } from './types'

function fakeClient(reply: { stop_reason: string; text?: string }) {
  const stream = vi.fn((_params: Record<string, unknown>) => ({
    finalMessage: async () => ({
      stop_reason: reply.stop_reason,
      content: [
        { type: 'thinking', thinking: '', signature: '' },
        ...(reply.text === undefined ? [] : [{ type: 'text', text: reply.text }]),
      ],
    }),
  }))
  return { client: { beta: { messages: { stream } } } as unknown as Anthropic, stream }
}

const data: SummaryRequest = {
  month: 'December 2026', today: '2026-12-24', currency: 'INR', spent: 100, lastMonthSameDays: null,
  projectedForMonth: null, categories: [], largest: [], insights: [],
}

const receipt: ReceiptRequest = { image: 'aGVsbG8=', today: '2026-12-24', currency: 'INR', categories: ['Food', 'Other'] }

describe('monthly summary', () => {
  it('asks Claude with a fallback and returns the text', async () => {
    const { client, stream } = fakeClient({ stop_reason: 'end_turn', text: '- Spent 100.\n' })
    expect(await writeSummary(data, client)).toBe('- Spent 100.')
    expect(stream.mock.calls[0][0]).toMatchObject({
      model: 'claude-opus-5-6',
      fallbacks: 'default',
      betas: ['server-side-fallback-2026-07-01'],
      output_config: { effort: 'medium' },
      messages: [{ role: 'user', content: JSON.stringify(data) }],
    })
  })

  it.each([
    ['refusal', /declined/],
    ['max_tokens', /could not be used/],
  ])('reports a %s reply', async (stop_reason, message) => {
    await expect(writeSummary(data, fakeClient({ stop_reason, text: 'x' }).client)).rejects.toThrow(message)
  })

  it('sends totals in whole units, not the whole history', () => {
    const expense = (date: string, amount: number) => ({
      id: date, date, amount, categoryId: 'food', note: 'x', paymentMethod: 'upi' as const, createdAt: 0,
    })
    const request = buildSummaryRequest(
      [expense('2026-12-02', 150_50), expense('2026-12-03', 49_50), expense('2025-01-01', 999_00)],
      DEFAULT_CATEGORIES,
      '2026-12-24',
      'INR',
      (minor) => String(minor / 100),
    )
    expect(request).toMatchObject({ spent: 200, lastMonthSameDays: null })
    expect(request.categories).toEqual([{ name: 'Food', spent: 200, lastMonthSameDays: null, budget: null }])
    expect(request.largest.map((e) => e.amount)).toEqual([150.5, 49.5])
  })
})

describe('reading a receipt with Claude', () => {
  const reply = (value: object) => fakeClient({ stop_reason: 'end_turn', text: JSON.stringify(value) }).client

  it('returns sensible values', async () => {
    const client = reply({ amount: 525, date: '2026-12-21', merchant: ' Spice Garden ', category: 'Food' })
    expect(await readReceipt(receipt, client)).toEqual({
      amount: 525, date: '2026-12-21', merchant: 'Spice Garden', category: 'Food',
    })
  })

  it('drops values that make no sense', async () => {
    const client = reply({ amount: -5, date: '2027-01-01', merchant: '', category: 'Travel' })
    expect(await readReceipt(receipt, client)).toEqual({ amount: null, date: null, merchant: null, category: null })
  })

  it('explains an unreadable reply', async () => {
    const client = fakeClient({ stop_reason: 'end_turn', text: 'not json' }).client
    await expect(readReceipt(receipt, client)).rejects.toThrow(/could not be read/)
  })
})

describe('who may use AI', () => {
  const request = (headers: Record<string, string> = {}) => new Request('http://localhost/api/summary', { headers })
  const hosted = { NODE_ENV: 'production', NEON_AUTH_BASE_URL: 'https://x.neon.tech/auth', AI_ALLOWED_EMAILS: 'Me@Example.com' }

  const status = async (env: Record<string, string>, headers?: Record<string, string>, email: string | null = null) => {
    const access = await checkAccess(request(headers), env, async () => email)
    return access.ok ? 200 : access.status
  }

  it('is open while developing on your own computer', async () => {
    expect(await status({ NODE_ENV: 'development' })).toBe(200)
  })

  it('refuses requests made by other websites', async () => {
    expect(await status({ NODE_ENV: 'development' }, { 'sec-fetch-site': 'cross-site' })).toBe(403)
  })

  it('is closed on a hosted site until an allowed person signs in', async () => {
    expect(await status({ NODE_ENV: 'production' }, {}, 'me@example.com')).toBe(403)
    expect(await status(hosted)).toBe(401)
    expect(await status(hosted, {}, 'other@example.com')).toBe(403)
    expect(await status(hosted, {}, 'me@example.com')).toBe(200)
  })

  it('stays closed when the sign-in cannot be checked', async () => {
    const access = await checkAccess(request(), hosted, async () => {
      throw new Error('unreachable')
    })
    expect(access).toMatchObject({ ok: false, status: 503 })
  })

  it('refuses a request that arrives under another name, as a DNS rebinding attack would', async () => {
    expect(await status({ NODE_ENV: 'development' }, { host: 'evil.example:3210' })).toBe(403)
    expect(await status({ NODE_ENV: 'production', AI_ALLOW_ANONYMOUS: 'true' }, { host: 'evil.example' })).toBe(403)
    for (const host of ['localhost:3210', '127.0.0.1:3210', '[::1]:3210', '192.168.1.20:3210', 'app.localhost']) {
      expect(await status({ NODE_ENV: 'development' }, { host })).toBe(200)
    }
  })

  it('can be opened for a production build run at home', async () => {
    expect(await status({ NODE_ENV: 'production', AI_ALLOW_ANONYMOUS: 'true' })).toBe(200)
  })
})

describe('limits on what a receipt request may carry', () => {
  const send = (changes: object) =>
    receiptRoute(
      new Request('http://localhost/api/receipt', {
        method: 'POST',
        body: JSON.stringify({ ...receipt, ...changes }),
        headers: { 'content-type': 'application/json' },
      }),
    )

  it.each([
    ['a currency that is not a code', { currency: 'x'.repeat(1000) }],
    ['a very long category name', { categories: ['x'.repeat(61)] }],
  ])('turns away %s', async (_what, changes) => {
    expect((await send(changes)).status).toBe(400)
  })
})

describe('the routes', () => {
  const post = (route: typeof summaryRoute, body: string, type = 'application/json') =>
    route(new Request('http://localhost/api', { method: 'POST', body, headers: { 'content-type': type } }))

  it.each([
    ['summary', summaryRoute],
    ['receipt', receiptRoute],
  ])('%s turns away bad requests before calling Claude', async (_name, route) => {
    expect((await post(route, '{}', 'text/plain')).status).toBe(415)
    expect((await post(route, 'not json')).status).toBe(400)
    expect((await post(route, '{}')).status).toBe(400)
    expect((await post(route, `"${'x'.repeat(5_000_000)}"`)).status).toBe(413)
  })
})
