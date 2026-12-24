// Reads the many ways banks and shops write a date. Returns 'YYYY-MM-DD' or null.

import { toISODate } from './dates'

export type DateOrder = 'dmy' | 'mdy'

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

const NUMERIC = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4}|\d{2})$/
const ISO = /^(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})$/
const DAY_MONTH_NAME = /^(\d{1,2})(?:st|nd|rd|th)?[\s\-/,.]*([a-z]{3,9})[\s\-/,.']*(\d{4}|\d{2})$/
const MONTH_NAME_DAY = /^([a-z]{3,9})[\s\-/,.]*(\d{1,2})(?:st|nd|rd|th)?[\s\-/,.']+(\d{4}|\d{2})$/

function build(year: number, month: number, day: number): string | null {
  const full = year < 100 ? 2000 + year : year
  const date = new Date(full, month - 1, day)
  const real = date.getFullYear() === full && date.getMonth() === month - 1 && date.getDate() === day
  return real && full >= 2000 ? toISODate(date) : null
}

/** Drops a trailing time, such as "14:05:11" or "T14:05:11Z". */
const withoutTime = (value: string) =>
  value.trim().toLowerCase().replace(/(t|,?\s+(at\s+)?)\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*(am|pm|z|[+-]\d{2}:?\d{2})?$/, '')

export function parseDate(value: string, order: DateOrder): string | null {
  const text = withoutTime(value)
  let match = ISO.exec(text)
  if (match) return build(Number(match[1]), Number(match[2]), Number(match[3]))

  match = NUMERIC.exec(text)
  if (match) {
    const [first, second, year] = [Number(match[1]), Number(match[2]), Number(match[3])]
    return order === 'dmy' ? build(year, second, first) : build(year, first, second)
  }

  match = DAY_MONTH_NAME.exec(text)
  if (match) return build(Number(match[3]), MONTHS.indexOf(match[2].slice(0, 3)) + 1, Number(match[1]))

  match = MONTH_NAME_DAY.exec(text)
  if (match) return build(Number(match[3]), MONTHS.indexOf(match[1].slice(0, 3)) + 1, Number(match[2]))

  return null
}

/** Whether 03/04 means 3 April or 4 March, from any value in the column that can only mean one. */
export function detectDateOrder(values: string[], fallback: DateOrder): DateOrder {
  for (const value of values) {
    const match = NUMERIC.exec(withoutTime(value))
    if (!match) continue
    if (Number(match[1]) > 12) return 'dmy'
    if (Number(match[2]) > 12) return 'mdy'
  }
  return fallback
}
