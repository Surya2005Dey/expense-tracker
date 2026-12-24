import { describe, expect, it } from 'vitest'
import type { Expense } from '../types'
import { DEFAULT_CATEGORIES } from './categories'
import { toCSV } from './csv'
import { defaultSettings, parseCSV, parseSignedAmount, planImport, readSheet } from './csv-import'
import { detectDateOrder, parseDate } from './parse-date'

const TODAY = '2026-12-24'

function plan(csv: string, existing: Expense[] = [], changes = {}) {
  const sheet = readSheet(csv)
  const settings = { ...defaultSettings(sheet, TODAY, 'INR', 'upi'), ...changes }
  return planImport(sheet, settings, DEFAULT_CATEGORIES, existing)
}

const expense = (changes: Partial<Expense> = {}): Expense => ({
  id: 'e1', amount: 99_50, categoryId: 'food', date: '2026-12-20', note: 'Tea, "special"',
  paymentMethod: 'card', createdAt: 0, ...changes,
})

describe('parseCSV', () => {
  it('handles quotes, commas and line breaks inside a cell', () => {
    expect(parseCSV('\uFEFFa,b\r\n"1,2","say ""hi""\nthere"\r\n\r\n')).toEqual([['a', 'b'], ['1,2', 'say "hi"\nthere']])
  })

  it.each([';', '\t'])('works with %j between columns', (separator) => {
    expect(parseCSV(['Date', 'Amount'].join(separator) + '\n' + ['1/2/2026', '12,50'].join(separator))).toEqual([
      ['Date', 'Amount'],
      ['1/2/2026', '12,50'],
    ])
  })
})

describe('reading amounts', () => {
  it.each([
    ['₹1,234.50', 123450],
    ['Rs. 450', 45000],
    ['1,00,000', 10000000],
    ['1.234,56', 123456],
    ['12,50', 1250],
    ['-120', -12000],
    ['(450.00)', -45000],
    ['450 Dr', -45000],
    ['450.00 Cr', 45000],
  ])('reads %s', (input, expected) => {
    expect(parseSignedAmount(input)).toBe(expected)
  })

  it.each(['', 'abc', '12-12-2026', '--'])('rejects %j', (input) => {
    expect(parseSignedAmount(input)).toBeNull()
  })
})

describe('reading dates', () => {
  it.each([
    ['2026-12-24', '2026-12-24'],
    ['2026-12-24 14:05:11', '2026-12-24'],
    ['24/12/2026', '2026-12-24'],
    ['24-12-26', '2026-12-24'],
    ['24-Dec-26', '2026-12-24'],
    ['24 December 2026', '2026-12-24'],
    ['Dec 24, 2026', '2026-12-24'],
    ['31/02/2026', null],
    ['soon', null],
  ])('reads %s', (input, expected) => {
    expect(parseDate(input, 'dmy')).toBe(expected)
  })

  it('works out the order from the column', () => {
    expect(detectDateOrder(['01/02/2026', '12/13/2026'], 'dmy')).toBe('mdy')
    expect(detectDateOrder(['01/02/2026', '13/12/2026'], 'mdy')).toBe('dmy')
    expect(detectDateOrder(['01/02/2026'], 'dmy')).toBe('dmy')
  })
})

describe('importing', () => {
  const exported = toCSV(
    [expense(), expense({ id: 'e2', note: '=SUM(A1)', categoryId: 'rent', amount: 12_000_00, paymentMethod: 'bank' })],
    DEFAULT_CATEGORIES,
  )

  it('reads back the app’s own export', () => {
    const result = plan('\uFEFF' + exported)
    expect(result.problems).toEqual([])
    expect(result.ready.map(({ line, ...row }) => row)).toEqual([
      { date: '2026-12-20', amount: 99_50, note: 'Tea, "special"', categoryId: 'food', paymentMethod: 'card' },
      { date: '2026-12-20', amount: 12_000_00, note: '=SUM(A1)', categoryId: 'rent', paymentMethod: 'bank' },
    ])
  })

  it('skips what is already here, one for one', () => {
    const twice = exported + '\r\n2026-12-20,99.50,Food,"Tea, ""special""",card\r\n'
    const result = plan(twice, [expense()])
    expect(result.duplicates).toBe(1)
    expect(result.ready).toHaveLength(2)
    expect(plan(twice, [expense()], { skipDuplicates: false }).ready).toHaveLength(3)
  })

  const statement = [
    'Account statement for XXXX1234',
    'Period: 01/12/2026 to 24/12/2026',
    '',
    'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
    '01/12/2026,UPI-SWIGGY ORDER-123,0001,01/12/2026,"1,250.00",,"40,000.00"',
    '02/12/2026,SALARY CREDIT,0002,02/12/2026,,"50,000.00","90,000.00"',
    '05/12/2026,NEFT AIRTEL BROADBAND,0003,05/12/2026,999.00,,"89,001.00"',
    '13/12/2026,POS 4123 RELIANCE DIGITAL,0004,13/12/2026,"3,499.00",,"85,502.00"',
  ].join('\n')

  it('reads a bank statement', () => {
    const result = plan(statement)
    expect(result.skipped).toBe(1)
    expect(result.problems).toEqual([])
    expect(result.ready.map((r) => [r.date, r.amount, r.categoryId, r.paymentMethod])).toEqual([
      ['2026-12-01', 1250_00, 'food', 'upi'],
      ['2026-12-05', 999_00, 'bills', 'bank'],
      ['2026-12-13', 3499_00, 'shopping', 'card'],
    ])
  })

  it('reads a column that says debit or credit', () => {
    const result = plan('Date,Details,Amount,Debit/Credit\n2026-12-01,Rent,9000,Debit\n2026-12-02,Salary,50000,Credit\n')
    expect(result.ready).toMatchObject([{ amount: 9000_00, categoryId: 'rent' }])
    expect(result.skipped).toBe(1)
  })

  it('takes only money out when one column has both signs', () => {
    const result = plan('Date,Description,Amount\n2026-12-01,Uber trip,-250\n2026-12-02,Refund,100\n')
    expect(result.ready).toMatchObject([{ amount: 250_00, categoryId: 'transport' }])
    expect(result.skipped).toBe(1)
  })

  it('offers to add categories the file names', () => {
    const csv = 'Date,Amount,Category\n2026-12-01,10,Pets\n2026-12-02,20,pets\n'
    expect(plan(csv).newCategories).toEqual(['Pets'])
    expect(plan(csv, [], { createCategories: false })).toMatchObject({
      newCategories: [],
      ready: [{ categoryId: 'other' }, { categoryId: 'other' }],
    })
  })

  it('explains rows it cannot read', () => {
    const result = plan('Date,Amount\nyesterday,10\n2027-01-01,10\n2026-12-01,ten\n')
    expect(result.ready).toEqual([])
    expect(result.problems).toEqual([
      { line: 2, reason: '“yesterday” is not a date' },
      { line: 3, reason: '2027-01-01 is in the future' },
      { line: 4, reason: '“ten” is not an amount' },
    ])
  })
})
