import type { Category, Expense } from '../types'

function cell(value: string): string {
  // A leading =, +, - or @ makes a spreadsheet run the text as a formula.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  // Some spreadsheets separate cells with semicolons or tabs, so those are quoted too.
  return /[",;\t\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

export function toCSV(expenses: Expense[], categories: Category[]): string {
  const names = new Map(categories.map((c) => [c.id, c.name]))
  const rows = [
    ['Date', 'Amount', 'Category', 'Note', 'Paid with'],
    ...expenses.map((e) => [
      e.date,
      (e.amount / 100).toFixed(2),
      names.get(e.categoryId) ?? '',
      e.note,
      e.paymentMethod,
    ]),
  ]
  return rows.map((row) => row.map(cell).join(',')).join('\r\n')
}
