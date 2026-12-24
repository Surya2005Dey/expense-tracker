// Turns a CSV file (this app's export, a spreadsheet or a bank statement) into
// expenses. Pure functions: nothing is saved until the person confirms.

import type { Category, Expense, PaymentMethod } from '../types'
import { guessCategory } from './categorize'
import { detectDateOrder, parseDate, type DateOrder } from './parse-date'

/** Splits CSV text into rows of cells. Works with commas, semicolons or tabs. */
export function parseCSV(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  const delimiter = detectDelimiter(text)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false

  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char !== '"') cell += char
      else if (text[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = false
    } else if (char === '"' && cell.trim() === '') {
      quoted = true
      cell = ''
    } else if (char === delimiter) {
      row.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += char
  }
  if (cell !== '' || row.length > 0) rows.push([...row, cell])
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

/** The separator used most in the first lines, ignoring quoted text. */
function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 20).join('\n').replace(/"[^"]*"/g, '')
  const counts = [',', ';', '\t'].map((d) => [d, sample.split(d).length - 1] as const)
  return counts.sort((a, b) => b[1] - a[1])[0][0]
}

export type Field = 'date' | 'amount' | 'debit' | 'credit' | 'kind' | 'note' | 'category' | 'payment'

/** Column number for each field, or -1 when the file has none. */
export type Mapping = Record<Field, number>

export interface Sheet {
  header: string[]
  rows: string[][]
  /** Line number in the file of the first data row, for messages. */
  firstLine: number
}

const PATTERNS: Record<Field, RegExp> = {
  debit: /debit|withdraw|paid out|money out|^dr\.?( amount)?$/i,
  credit: /(^|[^a-z])credit( amount|s)?$|deposit|paid in|money in|^cr\.?( amount)?$/i,
  kind: /^(dr ?\/ ?cr|cr ?\/ ?dr|debit ?\/ ?credit|credit ?\/ ?debit|type|txn type|transaction type)$/i,
  date: /date/i,
  // A running balance is never the amount spent.
  amount: /^(?!.*balance)(.*(amount|amt|price|total|\binr\b|₹)|value$)/i,
  category: /category|^tags?$/i,
  note: /note|description|narration|details|particular|merchant|payee|remark|memo|title|^name$/i,
  payment: /paid with|payment|method|^mode|channel/i,
}

// A "Debit/Credit" marker column is claimed first, then money out and money in, before the plain
// "amount" column, so "Debit Amount" is not read as both.
const FIELD_ORDER: Field[] = ['kind', 'debit', 'credit', 'date', 'amount', 'category', 'note', 'payment']

export function detectColumns(header: string[]): Mapping {
  const mapping = Object.fromEntries(FIELD_ORDER.map((f) => [f, -1])) as Mapping
  const taken = new Set<number>()
  for (const field of FIELD_ORDER) {
    const index = header.findIndex((name, i) => !taken.has(i) && PATTERNS[field].test(name.trim()))
    if (index >= 0) {
      mapping[field] = index
      taken.add(index)
    }
  }
  return mapping
}

/** Bank statements often start with account details, so look for the line that names the columns. */
export function readSheet(text: string): Sheet {
  const all = parseCSV(text)
  const found = all.slice(0, 30).findIndex((row) => {
    const columns = detectColumns(row)
    return columns.date >= 0 && (columns.amount >= 0 || columns.debit >= 0)
  })
  const start = Math.max(0, found)
  return {
    header: (all[start] ?? []).map((name) => name.trim()),
    rows: all.slice(start + 1),
    firstLine: start + 2,
  }
}

/** Reads "₹1,234.50", "Rs. 450", "(450.00)", "450 Dr" or "1.234,56" as hundredths. Money out is negative when marked. */
export function parseSignedAmount(input: string): number | null {
  let text = input.trim().toLowerCase()
  if (!text) return null

  let sign = 1
  const marker = /\s*(dr|cr)\.?$/.exec(text)
  if (marker) {
    text = text.slice(0, marker.index)
    if (marker[1] === 'dr') sign = -1
  }
  if (/^\(.*\)$/.test(text)) {
    text = text.slice(1, -1)
    sign = -1
  }
  text = text.replace(/rs\.?|inr|usd|eur|gbp|aed|sgd|aud|cad|jpy|[₹$€£¥]|\s/g, '')
  if (/^[+-]|-$/.test(text)) {
    if (text.includes('-')) sign = -1
    text = text.replace(/^[+-]|-$/g, '')
  }
  // "1.234,56" and "12,50" use a comma for decimals; otherwise commas only group thousands.
  text = /^(\d{1,3}(\.\d{3})+|\d+),\d{1,2}$/.test(text) ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '')

  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(text)) return null
  const minor = Math.round(Number(text) * 100)
  return Number.isSafeInteger(minor) ? sign * minor : null
}

/** Which rows are spending, when a single amount column has both signs. */
export type Direction = 'all' | 'negative' | 'positive'

export function detectDirection(sheet: Sheet, mapping: Mapping): Direction {
  if (mapping.debit >= 0 || mapping.kind >= 0 || mapping.amount < 0) return 'all'
  const amounts = sheet.rows.map((row) => parseSignedAmount(row[mapping.amount] ?? ''))
  const negative = amounts.some((a) => a !== null && a < 0)
  const positive = amounts.some((a) => a !== null && a > 0)
  return negative && positive ? 'negative' : 'all'
}

export interface ImportSettings {
  mapping: Mapping
  dateOrder: DateOrder
  direction: Direction
  skipDuplicates: boolean
  /** Add categories named in the file that do not exist yet. */
  createCategories: boolean
  today: string
  defaultMethod: PaymentMethod
}

export function defaultSettings(sheet: Sheet, today: string, currency: string, defaultMethod: PaymentMethod): ImportSettings {
  const mapping = detectColumns(sheet.header)
  const dates = mapping.date >= 0 ? sheet.rows.map((row) => row[mapping.date] ?? '') : []
  return {
    mapping,
    dateOrder: detectDateOrder(dates, currency === 'USD' ? 'mdy' : 'dmy'),
    direction: detectDirection(sheet, mapping),
    skipDuplicates: true,
    createCategories: true,
    today,
    defaultMethod,
  }
}

export interface ImportRow {
  line: number
  date: string
  amount: number
  note: string
  /** Set when an existing category fits. */
  categoryId?: string
  /** Set when the file names a category to be added. */
  newCategory?: string
  paymentMethod: PaymentMethod
}

export interface ImportPlan {
  ready: ImportRow[]
  duplicates: number
  /** Money coming in, which is not an expense. */
  skipped: number
  problems: { line: number; reason: string }[]
  newCategories: string[]
}

const PAYMENT_WORDS: [PaymentMethod, RegExp][] = [
  ['upi', /\bupi\b|gpay|google ?pay|phonepe|paytm|bhim/],
  ['card', /card|\bvisa\b|mastercard|rupay|\bpos\b/],
  ['cash', /\bcash\b|\batm\b/],
  ['bank', /bank|neft|imps|rtgs|transfer|netbanking|\bach\b|\bnach\b|\becs\b/],
]

const guessPayment = (text: string) => PAYMENT_WORDS.find(([, pattern]) => pattern.test(text.toLowerCase()))?.[0]

/** A leading ' is added on export to stop spreadsheets running a note as a formula. */
const unguard = (value: string) => value.replace(/^'(?=[=+\-@])/, '')

const duplicateKey = (date: string, amount: number, note: string) => `${date}|${amount}|${note.trim().toLowerCase()}`

export function planImport(sheet: Sheet, settings: ImportSettings, categories: Category[], existing: Expense[]): ImportPlan {
  const { mapping, dateOrder, direction, today } = settings
  const plan: ImportPlan = { ready: [], duplicates: 0, skipped: 0, problems: [], newCategories: [] }
  const newNames = new Map<string, string>()

  // Each existing expense cancels out one identical row, so two real coffees on one day both survive.
  const seen = new Map<string, number>()
  for (const e of existing) {
    const key = duplicateKey(e.date, e.amount, e.note)
    seen.set(key, (seen.get(key) ?? 0) + 1)
  }

  const fallback = categories.find((c) => c.name === 'Other') ?? categories[0]

  sheet.rows.forEach((row, index) => {
    const line = sheet.firstLine + index
    const cell = (field: Field) => (mapping[field] >= 0 ? (row[mapping[field]] ?? '').trim() : '')
    const problem = (reason: string) => plan.problems.push({ line, reason })

    let amount: number
    if (mapping.debit >= 0) {
      const debit = parseSignedAmount(cell('debit'))
      if (!debit) {
        // Nothing paid out on this line: money in, or an opening balance.
        if (parseSignedAmount(cell('credit'))) plan.skipped++
        else problem('No amount')
        return
      }
      amount = Math.abs(debit)
    } else {
      const signed = parseSignedAmount(cell('amount'))
      if (signed === null) return problem(cell('amount') ? `“${cell('amount')}” is not an amount` : 'No amount')
      const moneyIn = /^(cr|credit|income|deposit)/.test(cell('kind').toLowerCase())
      const wanted = direction === 'all' || (direction === 'negative' ? signed < 0 : signed > 0)
      if (moneyIn || !wanted || signed === 0) {
        plan.skipped++
        return
      }
      amount = Math.abs(signed)
    }

    const date = parseDate(cell('date'), dateOrder)
    if (!date) return problem(cell('date') ? `“${cell('date')}” is not a date` : 'No date')
    if (date > today) return problem(`${date} is in the future`)

    const note = unguard(cell('note')).replace(/\s+/g, ' ').slice(0, 80)

    const key = duplicateKey(date, amount, note)
    const already = seen.get(key) ?? 0
    if (already > 0) {
      seen.set(key, already - 1)
      plan.duplicates++
      if (settings.skipDuplicates) return
    }

    const named = unguard(cell('category')).slice(0, 24).trim()
    let categoryId = categories.find((c) => c.name.toLowerCase() === named.toLowerCase())?.id
    let newCategory: string | undefined
    if (!categoryId && named && settings.createCategories) {
      newCategory = newNames.get(named.toLowerCase()) ?? named
      newNames.set(named.toLowerCase(), newCategory)
    }
    if (!categoryId && !newCategory) categoryId = guessCategory(`${named} ${note}`, categories) ?? fallback?.id

    const method = cell('payment')
    const paymentMethod =
      guessPayment(method) ?? guessPayment(note) ?? (mapping.debit >= 0 ? 'bank' : settings.defaultMethod)

    plan.ready.push({ line, date, amount, note, categoryId, newCategory, paymentMethod })
  })

  plan.newCategories = [...new Set(plan.ready.flatMap((row) => row.newCategory ?? []))]
  return plan
}
