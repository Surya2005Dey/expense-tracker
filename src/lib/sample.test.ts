import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CATEGORIES } from './categories'
import { generateSample } from './sample'

afterEach(() => vi.unstubAllEnvs())

describe('sample rows', () => {
  it('are stamped at the start of their local day, so what you add today lists above them', () => {
    // East of London, UTC midnight of "today" can still be hours in the future.
    vi.stubEnv('TZ', 'Asia/Kolkata')
    const { expenses } = generateSample('2026-12-25', DEFAULT_CATEGORIES, 'INR')
    const misplaced = expenses.filter((e) => {
      const sinceStartOfDay = e.createdAt - new Date(`${e.date}T00:00:00`).getTime()
      return sinceStartOfDay < 0 || sinceStartOfDay >= 60_000
    })
    expect(expenses.length).toBeGreaterThan(100)
    expect(misplaced).toHaveLength(0)
  })
})
