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

describe('harder receipts', () => {
  it.each([
    ['a tax table under the total', ['Item 100.00', 'Total 336.00', 'Total 320.00 8.00 8.00'], 336_00],
    ['a tax total', ['Total 525.00', 'CGST Total 12.50'], 525_00],
    ['a saving', ['Total 465.00', 'You saved Rs 35.00 on total MRP'], 465_00],
    ['a saving at the bottom', ['Total 500.00', 'Total Saved 45.00'], 500_00],
    ['a rounded grand total', ['Grand Total (Rounded) 525.00', 'Cash 1000.00'], 525_00],
    ['a round-off line', ['Total 525.00', 'Round Off Total 0.40'], 525_00],
    ['a quantity on the total line', ['Total Qty: 3 Total: 525.00', 'Cash 600.00'], 525_00],
    ['a phone number under an empty total', ['Latte 180.00', 'TOTAL: ____', 'Helpline 18002664332'], 180_00],
    ['a year under an empty total', ['Latte 180.00', 'TOTAL', 'Visit again 2027'], 180_00],
    ['a comma read for the decimal point', ['TOTAL 525,00'], 525_00],
    ['a euro amount', ['TOTAL EUR 12,50'], 12_50],
    ['dots grouping thousands', ['TOTAL 1.234,56'], 1234_56],
  ])('copes with %s', (_name, lines, expected) => {
    expect(read(lines).amount).toBe(expected)
  })

  it.each(['21/Dec/2026', '21.Dec.26', '21-DEC-2026'])('reads the date %s', (text) => {
    expect(read(['Shop', text]).date).toBe('2026-12-21')
  })

  it.each([
    ['SRI SAI VEGETABLES', 'Sri Sai Vegetables'],
    ["DOMINO'S PIZZA", "Domino's Pizza"],
  ])('reads the shop name %s', (line, expected) => {
    expect(read([line, 'Total 10.00']).merchant).toBe(expected)
  })
})

describe('not guessing from part of a word', () => {
  it.each(['TORRENT POWER', 'CURRENT BILL', 'TRENT LTD', 'CHAITANYA ENTERPRISES'])('does not treat %s as rent or food', (text) => {
    expect(['rent', 'food']).not.toContain(guessCategory(text, DEFAULT_CATEGORIES))
  })

  it('does not treat an automatic debit as transport', () => {
    expect(guessCategory('AUTO DEBIT SIP', DEFAULT_CATEGORIES)).not.toBe('transport')
    expect(guessCategory('Auto fare', DEFAULT_CATEGORIES)).toBe('transport')
  })

  it('still knows rent, and ignores a thank-you line', () => {
    expect(guessCategory('House rent December', DEFAULT_CATEGORIES)).toBe('rent')
    expect(guessCategory('DMART\nMilk 30.00\nThank you for shopping with us', DEFAULT_CATEGORIES)).toBe('groceries')
  })
})
