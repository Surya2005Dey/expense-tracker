import { describe, expect, it } from 'vitest'
import { toCSV } from './csv'
import { niceTicks, parseAmount } from './money'

describe('niceTicks', () => {
  it('covers the largest value in round steps', () => {
    expect(niceTicks(37_387)).toEqual([0, 10_000, 20_000, 30_000, 40_000])
    expect(niceTicks(900)).toEqual([0, 250, 500, 750, 1000])
    expect(niceTicks(0)).toEqual([0, 1])
  })
})

describe('parseAmount', () => {
  it.each([
    ['120', 12000],
    ['99.50', 9950],
    ['1,250.5', 125050],
    ['.5', 50],
  ])('reads %s', (input, expected) => {
    expect(parseAmount(input)).toBe(expected)
  })

  it.each(['', '0', '-5', 'abc', '12.345', '1e5'])('rejects "%s"', (input) => {
    expect(parseAmount(input)).toBeNull()
  })
})

describe('toCSV', () => {
  const categories = [{ id: 'food', name: 'Food', icon: '', budget: 0, fixed: false, position: 1 }]
  const row = (note: string) =>
    toCSV(
      [{ id: 'e1', amount: 9950, categoryId: 'food', date: '2026-12-24', note, paymentMethod: 'upi', createdAt: 0 }],
      categories,
    ).split('\r\n')[1]

  it('quotes commas and quotes', () => {
    expect(row('tea, "special"')).toBe('2026-12-24,99.50,Food,"tea, ""special""",upi')
  })

  it('stops a note being run as a spreadsheet formula', () => {
    expect(row('=1+1')).toBe("2026-12-24,99.50,Food,'=1+1,upi")
  })
})
