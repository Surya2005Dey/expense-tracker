import { describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from './categories'
import { guessCategory } from './categorize'
import { parseReceipt } from './receipt'

const read = (lines: string[]) => parseReceipt(lines.join('\n'), '2026-12-24', 'dmy')

describe('reading a receipt', () => {
  const restaurant = [
    'SPICE GARDEN RESTAURANT',
    '12 MG Road, Pune 411001',
    'Phone: 9876543210',
    'GSTIN 27ABCDE1234F1Z5',
    'Date: 21/12/2026  Bill No 4521',
    'Paneer Tikka      1   280.00',
    'Butter Naan       4   220.00',
    'Sub Total             500.00',
    'CGST 2.5%              12.50',
    'SGST 2.5%              12.50',
    'Grand Total         Rs 525.00',
    'Thank you, visit again',
  ]

  it('finds the total, date and name', () => {
    expect(read(restaurant)).toEqual({ amount: 525_00, date: '2026-12-21', merchant: 'Spice Garden Restaurant' })
  })

  it('reads a total printed on the line below its label', () => {
    expect(read(['Corner Store', 'NET AMOUNT', '₹ 1,240', 'Cash 1,500']).amount).toBe(1240_00)
  })

  it('falls back to the largest price when nothing is labelled', () => {
    expect(read(['Cafe', 'Latte 180.00', 'Muffin 95.00', 'Ph 9876543210']).amount).toBe(180_00)
  })

  it('ignores dates that cannot be a receipt’s', () => {
    expect(read(['Shop', 'Best before 01/06/2027', 'Since 12/03/2010', '20 Dec 2026', 'Total 10.00']).date).toBe(
      '2026-12-20',
    )
  })

  it.each([
    ['Total Rs.525.00', 525_00],
    ['TOTAL: 525.', 525_00],
    ['Total 1,00,000.00', 100000_00],
    ['Total (incl. 18% GST) 236.00', 236_00],
  ])('reads "%s"', (line, expected) => {
    expect(read([line]).amount).toBe(expected)
  })

  it('returns nothing for unreadable text', () => {
    expect(read(['~~ ..', '|||'])).toEqual({ amount: null, date: null, merchant: '' })
  })
})

describe('guessing a category', () => {
  it.each([
    ['Spice Garden Restaurant', 'food'],
    ['UPI/UBER EATS', 'food'],
    ['Uber trip', 'transport'],
    ['BigBasket order', 'groceries'],
    ['Apollo Pharmacy', 'health'],
    ['Netflix', 'entertainment'],
    ['Electricity bill', 'bills'],
  ])('puts %s under %s', (text, expected) => {
    expect(guessCategory(text, DEFAULT_CATEGORIES)).toBe(expected)
  })

  it('does not guess when nothing fits', () => {
    expect(guessCategory('Ravi', DEFAULT_CATEGORIES)).toBeUndefined()
  })
})
