// Picks the total, date and shop name out of the text read from a receipt.
// Reading a photo is never perfect, so the person checks these before saving.

import { parseDate, type DateOrder } from './parse-date'

export interface ReceiptGuess {
  /** Hundredths, or null when no total was found. */
  amount: number | null
  date: string | null
  merchant: string
}

// Money as printed: 1,234.50 or Rs.1234 or 1,00,000.00, but not parts of longer numbers or percentages.
const MONEY = /(?<!\d)(?<!\d[.,])(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d{1,2})?(?!\d|[.,]\d|%)/g

const toMinor = (whole: string, decimals = '') => Math.round(Number(whole.replace(/,/g, '') + decimals) * 100)

interface Found {
  minor: number
  decimals: boolean
}

function moneyIn(line: string): Found[] {
  return [...line.matchAll(MONEY)].map((m) => ({ minor: toMinor(m[1], m[2]), decimals: m[2] !== undefined }))
}

/** Labels for the amount to pay, most reliable first. */
const TOTAL_LABELS: RegExp[] = [
  /grand ?total|amount payable|net payable|total payable|amount due|total due|balance due/,
  /net (amount|total)|total amount|bill (amount|total)|you pay|to pay|amount paid|total paid/,
  /\btotal\b/,
  /\bamount\b/,
]

// Lines that mention "total" but are not the amount to pay.
const NOT_TOTAL = /sub[ -]?total|total (items?|qty|quantity|savings?|discount|tax|gst|cgst|sgst|vat)|savings|taxable|round/

function findAmount(lines: string[]): number | null {
  for (const label of TOTAL_LABELS) {
    // The total usually comes near the bottom, so search upwards.
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].toLowerCase()
      if (!label.test(line) || NOT_TOTAL.test(line)) continue
      // The figure is on the same line, or printed just below the label.
      const values = moneyIn(lines[i]).length > 0 ? moneyIn(lines[i]) : moneyIn(lines[i + 1] ?? '')
      const last = values.filter((v) => v.minor > 0).at(-1)
      if (last) return last.minor
    }
  }
  // No label: take the largest figure written like money, ignoring phone and bill numbers.
  const priced = lines.flatMap(moneyIn).filter((v) => v.decimals && v.minor > 0 && v.minor < 100_000_000)
  return priced.length > 0 ? Math.max(...priced.map((v) => v.minor)) : null
}

const DATE_LIKE =
  /\d{4}[/.\-]\d{1,2}[/.\-]\d{1,2}|\d{1,2}[/.\-]\d{1,2}[/.\-](?:\d{4}|\d{2})|\d{1,2}[\s\-]?[a-z]{3,9}[\s\-,']*\d{2,4}|[a-z]{3,9} \d{1,2},? \d{4}/gi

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

const NOT_A_NAME = /invoice|receipt|cash ?memo|bill of supply|welcome|thank|gstin|phone|tel:|date|order|table|www\.|@/

function findMerchant(lines: string[]): string {
  for (const line of lines.slice(0, 6)) {
    const name = line.replace(/[^\p{L}\p{N}&'. -]/gu, ' ').replace(/\s+/g, ' ').trim()
    const letters = name.match(/\p{L}/gu)?.length ?? 0
    if (letters < 3 || letters < name.length / 2 || NOT_A_NAME.test(line.toLowerCase())) continue
    // SHOUTING NAMES read better as Title Case.
    const tidy = name === name.toUpperCase() ? name.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : name
    return tidy.slice(0, 40).trim()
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
