// Picks the total, date and shop name out of the text read from a receipt.
// Reading a photo is never perfect, so the person checks these before saving.

import { parseDate, type DateOrder } from './parse-date'

export interface ReceiptGuess {
  /** Hundredths, or null when no total was found. */
  amount: number | null
  date: string | null
  merchant: string
}

// Money as printed: 1,234.50, 1,00,000, Rs.1234, 1.234,56 or 12,50, but not parts of longer numbers or percentages.
const MONEY =
  /(?<!\d)(?<!\d[.,])(\d{1,3}(?:\.\d{3})+(?=,\d{2}(?![\d.,]))|\d{1,3}(?:,\d{2,3})*,\d{3}|\d+)(\.\d{1,2}|,\d{2})?(?!\d|[.,]\d|%)/g

const toMinor = (whole: string, decimals = '') =>
  Math.round(Number(whole.replace(/[.,]/g, '') + decimals.replace(',', '.')) * 100)

interface Found {
  minor: number
  decimals: boolean
}

function moneyIn(line: string): Found[] {
  return [...line.matchAll(MONEY)]
    .filter((m) => m[2] !== undefined || !/^\d{8,}$/.test(m[1])) // a long bare number is a phone or bill number
    .map((m) => ({ minor: toMinor(m[1], m[2]), decimals: m[2] !== undefined }))
}

/** Labels for the amount to pay, most reliable first. */
const TOTAL_LABELS: RegExp[] = [
  /grand ?total|amount payable|net payable|total payable|amount due|total due|balance due/,
  /net (amount|total)|total amount|bill (amount|total)|you pay|to pay|amount paid|total paid/,
  /\btotal\b/,
  /\bamount\b/,
]

// Lines that mention "total" but are not the amount to pay.
const NOT_TOTAL =
  /sub[ -]?total|saved|savings?|you save|taxable|tendered|received|\bchange\b|total\s*(discount|tax|gst|cgst|sgst|igst|vat|mrp)|(discount|tax|gst|cgst|sgst|igst|vat|mrp)\s*total|round(ed|ing)?[ -]*off|round(ing)? (adj|diff)|^\W*round/

/** "Total Qty: 3" counts things, not money. */
const QUANTITY = /total\s*(no\.?\s*of\s*)?(items?|qty|quantity)\s*[:.=-]*\s*\d+(\.\d+)?/g

/** A line holding nothing but an amount, such as "₹ 1,240". */
const AMOUNT_ALONE = /^\W*(rs\.?|inr|usd|eur|gbp)?\W*[\d.,]+\s*(\/-)?\W*$/i

function findAmount(lines: string[]): number | null {
  for (const [rank, label] of TOTAL_LABELS.entries()) {
    const found: number[] = []
    // The total usually comes near the bottom, so search upwards.
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].toLowerCase()
      const rest = line.replace(QUANTITY, ' ')
      if (!label.test(line) || NOT_TOTAL.test(rest)) continue
      let values = moneyIn(rest)
      // The figure may be printed just below its label, on a line of its own.
      if (values.length === 0 && rest === line && AMOUNT_ALONE.test(lines[i + 1] ?? '')) values = moneyIn(lines[i + 1])
      const last = values.filter((v) => v.minor > 0).at(-1)
      if (last) found.push(last.minor)
    }
    // A bare "total" or "amount" also heads tax tables, so there the largest figure is the one to pay.
    if (found.length > 0) return rank < 2 ? found[0] : Math.max(...found)
  }
  // No label: take the largest figure written like money, ignoring phone and bill numbers.
  const priced = lines.flatMap(moneyIn).filter((v) => v.decimals && v.minor > 0 && v.minor < 100_000_000)
  return priced.length > 0 ? Math.max(...priced.map((v) => v.minor)) : null
}

const DATE_LIKE =
  /\d{4}[/.\-]\d{1,2}[/.\-]\d{1,2}|\d{1,2}[/.\-]\d{1,2}[/.\-](?:\d{4}|\d{2})|\d{1,2}[\s\-/.]?[a-z]{3,9}[\s\-,'/.]*\d{2,4}|[a-z]{3,9} \d{1,2},? \d{4}/gi

function findDate(lines: string[], today: string, order: DateOrder): string | null {
  for (const line of lines) {
    for (const match of line.match(DATE_LIKE) ?? []) {
      const date = parseDate(match, order)
      // A receipt is not from the future, and rarely from more than a year back.
      if (date && date <= today && date >= `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`) return date
    }
  }
  return null
}

// Whole words only: "vegetables" is not a "table".
const NOT_A_NAME =
  /\b(invoice|receipt|cash ?memo|bill of supply|welcome|thank\w*|gstin?|phone|tel|date|order|table)s?\b|www\.|@/

/** SHOUTING NAMES read better as Title Case. A letter after an apostrophe stays small. */
const titleCase = (name: string) =>
  name.toLowerCase().replace(/(^|[\s.&-])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase())

function findMerchant(lines: string[]): string {
  for (const line of lines.slice(0, 6)) {
    const name = line.replace(/[^\p{L}\p{N}&'. -]/gu, ' ').replace(/\s+/g, ' ').trim()
    const letters = name.match(/\p{L}/gu)?.length ?? 0
    if (letters < 3 || letters < name.length / 2 || NOT_A_NAME.test(line.toLowerCase())) continue
    return (name === name.toUpperCase() ? titleCase(name) : name).slice(0, 40).trim()
  }
  return ''
}

export function parseReceipt(text: string, today: string, order: DateOrder): ReceiptGuess {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  return {
    amount: findAmount(lines),
    date: findDate(lines, today, order),
    merchant: findMerchant(lines),
  }
}
