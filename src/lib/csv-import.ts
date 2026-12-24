// Turns a CSV file (this app's export, a spreadsheet or a bank statement) into
// expenses. Pure functions: nothing is saved until the person confirms.

import type { Category, Expense, PaymentMethod } from '../types'
import { guessCategory } from './categorize'
import { MAX_AMOUNT, toDecimalPoint } from './money'
import { detectDateOrder, parseDate, type DateOrder } from './parse-date'
import { cleanText, clip } from './text'

interface Row {
  cells: string[]
  /** Line of the file where the row starts, for messages. */
  line: number
}

function parseRows(text: string, delimiter: string): Row[] {
  const rows: Row[] = []
  let cells: string[] = []
  let cell = ''
  let quoted = false
  let line = 1
  let start = 1

  const endRow = () => {
    cells.push(cell)
    if (cells.some((c) => c.trim() !== '')) rows.push({ cells, line: start })
    cells = []
    cell = ''
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    // A line break is \n, \r\n or a lone \r. Inside quotes it still counts as a line of the file.
    const lineBreak = char === '\n' || (char === '\r' && text[i + 1] !== '\n')
    if (lineBreak) line++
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
      cells.push(cell)
      cell = ''
    } else if (lineBreak) {
      endRow()
      start = line
    } else if (char !== '\r') cell += char
  }
  if (cell !== '' || cells.length > 0) endRow()
  return rows
}

/** Commas, semicolons and tabs, the one used most in the first lines coming first. */
function delimitersByUse(text: string): string[] {
  const sample = text.split(/\r?\n/).slice(0, 20).join('\n').replace(/"[^"]*"/g, '')
  return [',', ';', '\t'].sort((a, b) => sample.split(b).length - sample.split(a).length)
}

export type Field = 'date' | 'amount' | 'debit' | 'credit' | 'kind' | 'note' | 'category' | 'payment'

/** Column number for each field, or -1 when the file has none. */
export type Mapping = Record<Field, number>

export interface Sheet {
  header: string[]
  rows: string[][]
  /** Line number in the file of each data row, for messages. */
  lines: number[]
}

// Each list is tried in order, so a better name wins over a looser one.
const PATTERNS: Record<Field, RegExp[]> = {
  kind: [/^(dr ?\/ ?cr|cr ?\/ ?dr|debit ?\/ ?credit|credit ?\/ ?debit|type|txn type|transaction type)$|sign$/i],
  debit: [/debit|withdraw|paid out|money out|^dr\.?( amount)?$/i],
  credit: [/(^|[^a-z])credit( amount|s)?$|deposit|paid in|money in|^cr\.?( amount)?$/i],
  date: [/date/i],
  // A running balance is never the amount spent, and the local amount beats a foreign one.
  amount: [
    /^(?!.*(balance|sign$|intl|international|foreign))(.*(amount|amt|price|total|\binr\b|₹)|value$)/i,
    /^(?!.*(balance|sign$))(.*(amount|amt|price|total|\binr\b|₹)|value$)/i,
  ],
  category: [/category|^tags?$/i],
  note: [/description|narration|particular|merchant|payee/i, /note|details|remark|memo|title|^name$/i],
  payment: [/paid with|payment|method|^mode|channel/i],
}

// A "Debit/Credit" marker column is claimed first, then money out and money in, before the plain
// "amount" column, so "Debit Amount" is not read as both.
const FIELD_ORDER: Field[] = ['kind', 'debit', 'credit', 'date', 'amount', 'category', 'note', 'payment']

/** What a column marking money in or out holds, instead of figures or descriptions. */
const MARK_WORDS = /^(dr|cr|debit|credit|income|expenses?|deposit|withdrawal|d|c)\.?$/i
const TWO_SIDED = /^(dr ?\/ ?cr|cr ?\/ ?dr|debit ?\/ ?credit|credit ?\/ ?debit)$/i

function isMarkColumn(rows: string[][], column: number): boolean {
  const values = rows.map((row) => (row[column] ?? '').trim()).filter(Boolean)
  return values.length > 0 && values.filter((value) => MARK_WORDS.test(value)).length >= values.length * 0.8
}

/** "Debit (INR)" → "Debit", so a currency in the name does not hide what the column is. */
const bare = (name: string) => name.replace(/\([^)]*\)|\b(inr|rs|usd)\b\.?|[₹$€£]/gi, ' ').replace(/\s+/g, ' ').trim()

/** Guesses the columns from their names and, when the rows are given, from what they hold. */
export function detectColumns(header: string[], rows?: string[][]): Mapping {
  const mapping = Object.fromEntries(FIELD_ORDER.map((f) => [f, -1])) as Mapping
  const taken = new Set<number>()

  const fits = (field: Field, pattern: RegExp, column: number) => {
    const name = header[column].trim()
    if (field === 'debit' || field === 'credit') {
      return !TWO_SIDED.test(bare(name)) && (pattern.test(name) || pattern.test(bare(name)))
    }
    if (!pattern.test(name)) return false
    if (!rows) return true
    if (field === 'kind') return isMarkColumn(rows, column)
    return field !== 'note' || !isMarkColumn(rows, column)
  }

  for (const field of FIELD_ORDER) {
    for (const pattern of PATTERNS[field]) {
      const column = header.findIndex((_, i) => !taken.has(i) && fits(field, pattern, i))
      if (column < 0) continue
      mapping[field] = column
      taken.add(column)
      break
    }
  }
  return mapping
}

/** How much a line looks like the one naming the columns: rows of data below it, then columns recognised. */
function headerRank(rows: Row[], at: number): number[] | null {
  const mapping = detectColumns(rows[at].cells)
  if (mapping.date < 0 || (mapping.amount < 0 && mapping.debit < 0)) return null
  const money = mapping.debit >= 0 ? [mapping.debit, mapping.credit] : [mapping.amount]
  const data = rows.slice(at + 1, at + 11).filter(({ cells }) => {
    const date = cells[mapping.date] ?? ''
    if (!parseDate(date, 'dmy') && !parseDate(date, 'mdy')) return false
    return money.some((column) => parseSignedAmount(cells[column] ?? '') !== null)
  }).length
  return [data, Number(mapping.note >= 0), Object.values(mapping).filter((column) => column >= 0).length]
}

function better(a: number[], b: number[]): boolean {
  const at = a.findIndex((value, i) => value !== b[i])
  return at >= 0 && a[at] > b[at]
}

/** Finds the separator and the line naming the columns: bank statements often start with account details. */
function layout(input: string): { rows: Row[]; start: number } {
  const text = input.replace(/^\uFEFF/, '')
  const delimiters = delimitersByUse(text)
  let best: { rows: Row[]; start: number; rank: number[] } | undefined
  for (const delimiter of delimiters) {
    const rows = parseRows(text, delimiter)
    for (let start = 0; start < Math.min(rows.length, 30); start++) {
      const rank = headerRank(rows, start)
      if (rank && (!best || better(rank, best.rank))) best = { rows, start, rank }
    }
  }
  return best ?? { rows: parseRows(text, delimiters[0]), start: 0 }
}

/** Splits CSV text into rows of cells. Works with commas, semicolons or tabs. */
export function parseCSV(input: string): string[][] {
  return layout(input).rows.map((row) => row.cells)
}

export function readSheet(text: string): Sheet {
  const { rows, start } = layout(text)
  const data = rows.slice(start + 1)
  return {
    header: (rows[start]?.cells ?? []).map((name) => name.trim()),
    rows: data.map((row) => row.cells),
    lines: data.map((row) => row.line),
  }
}

/** Reads "₹1,234.50", "Rs. 450/-", "(450.00)", "450 Dr" or "1.234,56" as hundredths. Money out is negative when marked. */
export function parseSignedAmount(input: string): number | null {
  let text = input.trim().toLowerCase().replace(/\/-/g, '')
  if (!text) return null

  let sign = 1
  const marker = /\s*(\((dr|cr)\.?\)|(dr|cr)\.?)$/.exec(text)
  if (marker) {
    text = text.slice(0, marker.index)
    if ((marker[2] ?? marker[3]) === 'dr') sign = -1
  }
  text = text.replace(/rs\.?|inr|usd|eur|gbp|aed|sgd|aud|cad|jpy|[₹$€£¥]|\s/g, '')
  if (/^\(.*\)$/.test(text)) {
    text = text.slice(1, -1)
    sign = -1
  }
  if (/^[+-]|-$/.test(text)) {
    if (text.includes('-')) sign = -1
    text = text.replace(/^[+-]|-$/g, '')
  }
  text = toDecimalPoint(text)

  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(text)) return null
  const minor = Math.round(Number(text) * 100)
  return Number.isSafeInteger(minor) ? sign * minor : null
}

/** An amount cell marked "Cr" is money in; "Dr" is money out. */
const CREDIT_MARK = /(^|[^a-z])cr\.?\)?$/i
const DEBIT_MARK = /(^|[^a-z])dr\.?\)?$/i

/** Which rows are spending, when a single amount column has both signs. */
export type Direction = 'all' | 'negative' | 'positive'

export function detectDirection(sheet: Sheet, mapping: Mapping): Direction {
  if (mapping.debit >= 0 || mapping.kind >= 0 || mapping.amount < 0) return 'all'
  const cells = sheet.rows.map((row) => (row[mapping.amount] ?? '').trim()).filter((cell) => !CREDIT_MARK.test(cell))
  if (cells.some((cell) => DEBIT_MARK.test(cell))) return 'negative'
  const amounts = cells.map((cell) => parseSignedAmount(cell) ?? 0)
  const negative = amounts.filter((amount) => amount < 0).length
  const positive = amounts.filter((amount) => amount > 0).length
  if (!negative || !positive) return 'all'
  // A statement is mostly spending, so the odd ones out are refunds or payments.
  return positive > negative ? 'positive' : 'negative'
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

function dateOrderFor(sheet: Sheet, column: number, currency: string): DateOrder {
  const dates = column >= 0 ? sheet.rows.map((row) => row[column] ?? '') : []
  return detectDateOrder(dates, currency === 'USD' ? 'mdy' : 'dmy')
}

export function defaultSettings(sheet: Sheet, today: string, currency: string, defaultMethod: PaymentMethod): ImportSettings {
  const mapping = detectColumns(sheet.header, sheet.rows)
  return {
    mapping,
    dateOrder: dateOrderFor(sheet, mapping.date, currency),
    direction: detectDirection(sheet, mapping),
    skipDuplicates: true,
    createCategories: true,
    today,
    defaultMethod,
  }
}

/** Settings after the person changes which column is which: what was guessed from a column is guessed again. */
export function remap(sheet: Sheet, settings: ImportSettings, mapping: Mapping, currency: string): ImportSettings {
  const changed = (...fields: Field[]) => fields.some((field) => mapping[field] !== settings.mapping[field])
  return {
    ...settings,
    mapping,
    dateOrder: changed('date') ? dateOrderFor(sheet, mapping.date, currency) : settings.dateOrder,
    direction: changed('amount', 'debit', 'kind') ? detectDirection(sheet, mapping) : settings.direction,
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

/** A note as it is stored: one line, at most 80 characters, no broken emoji. */
const tidyNote = (note: string) => clip(cleanText(note).replace(/\s+/g, ' ').trim(), 80)

const duplicateKey = (date: string, amount: number, note: string) => `${date}|${amount}|${tidyNote(note).toLowerCase()}`

export function planImport(sheet: Sheet, settings: ImportSettings, categories: Category[], existing: Expense[]): ImportPlan {
  const { mapping, dateOrder, direction, today } = settings
  const plan: ImportPlan = { ready: [], duplicates: 0, skipped: 0, problems: [], newCategories: [] }
  const newNames = new Map<string, string>()

  // Each existing expense cancels out one identical row, so two real coffees on one day both survive.
  const seen = new Map<string, number>()
  for (const e of existing) {
    if (e.sample) continue // demo rows are not the person's own spending
    const key = duplicateKey(e.date, e.amount, e.note)
    seen.set(key, (seen.get(key) ?? 0) + 1)
  }

  const fallback = categories.find((c) => c.name === 'Other') ?? categories[0]

  sheet.rows.forEach((row, index) => {
    const line = sheet.lines[index]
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
      const written = cell('amount')
      const signed = parseSignedAmount(written)
      if (signed === null) return problem(written ? `“${written}” is not an amount` : 'No amount')
      if (signed === 0) return problem('The amount is 0')
      // Money in is marked by a "Debit/Credit" column, or by "Cr" after the amount.
      const moneyIn = /^(cr|credit|income|deposit|c\.?$)/i.test(cell('kind')) || CREDIT_MARK.test(written)
      const wanted = direction === 'all' || (direction === 'negative' ? signed < 0 : signed > 0)
      if (moneyIn || !wanted) {
        plan.skipped++
        return
      }
      amount = Math.abs(signed)
    }
    if (amount > MAX_AMOUNT) return problem('The amount is too large')

    const date = parseDate(cell('date'), dateOrder)
    if (!date) return problem(cell('date') ? `“${cell('date')}” is not a date` : 'No date')
    if (date > today) return problem(`${date} is in the future`)

    const note = tidyNote(unguard(cell('note')))

    const key = duplicateKey(date, amount, note)
    const already = seen.get(key) ?? 0
    if (already > 0) {
      seen.set(key, already - 1)
      plan.duplicates++
      if (settings.skipDuplicates) return
    }

    const named = clip(cleanText(unguard(cell('category'))), 24).trim()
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
