// The rules behind the insights. Plain functions with no React or database, so
// they can be tested with made-up expenses and a made-up "today".

import type { Category, Expense } from '../types'
import {
  addDays, addMonths, dayOfMonth, daysBetween, daysInMonth, monthKey, monthName, ordinal, shortDate,
} from './dates'

export type Severity = 'critical' | 'warning' | 'info' | 'good'

export interface Insight {
  id: string
  kind: 'budget' | 'comparison' | 'unusual' | 'recurring' | 'leak'
  severity: Severity
  title: string
  detail: string
}

export interface InsightInput {
  expenses: Expense[]
  categories: Category[]
  today: string
  /** Formats hundredths as money. */
  money: (minor: number) => string
}

const MIN_DAYS_FOR_FORECAST = 7
const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, warning: 1, info: 2, good: 3 }

export const total = (list: Expense[]) => list.reduce((sum, e) => sum + e.amount, 0)

export function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

const earliestDate = (expenses: Expense[], today: string) =>
  expenses.reduce((earliest, e) => (e.date < earliest ? e.date : earliest), today)

/** This month's expenses up to today. */
export function thisMonth(expenses: Expense[], today: string): Expense[] {
  const month = monthKey(today)
  return expenses.filter((e) => monthKey(e.date) === month && e.date <= today)
}

/** Last month up to the same day, so part of a month is compared with part of a month. */
export function lastMonthToDate(expenses: Expense[], today: string): Expense[] {
  const current = monthKey(today)
  const previous = addMonths(current, -1)
  const day = dayOfMonth(today)
  const cutoff = day === daysInMonth(current) ? daysInMonth(previous) : Math.min(day, daysInMonth(previous))
  return expenses.filter((e) => monthKey(e.date) === previous && dayOfMonth(e.date) <= cutoff)
}

/** Comparing is only fair if last month was recorded from about its start. */
export function lastMonthWasTracked(expenses: Expense[], today: string): boolean {
  return earliestDate(expenses, today) <= `${addMonths(monthKey(today), -1)}-05`
}

/** Days of this month that have been recorded, so starting mid-month does not dilute the average. */
function trackedDays(expenses: Expense[], today: string): number {
  const monthStart = `${monthKey(today)}-01`
  const first = earliestDate(expenses, today)
  return daysBetween(first > monthStart ? first : monthStart, today) + 1
}

function projectMonthEnd(expenses: Expense[], categories: Category[], today: string): number | null {
  const current = thisMonth(expenses, today)
  const tracked = trackedDays(expenses, today)
  if (tracked < MIN_DAYS_FOR_FORECAST || current.length < 3) return null

  const fixedIds = new Set(categories.filter((c) => c.fixed).map((c) => c.id))
  const flexible = total(current.filter((e) => !fixedIds.has(e.categoryId)))
  const daysLeft = daysInMonth(monthKey(today)) - dayOfMonth(today)
  const previousMonth = addMonths(monthKey(today), -1)

  let fixed = 0
  for (const id of fixedIds) {
    const paid = total(current.filter((e) => e.categoryId === id))
    const lastTime = total(expenses.filter((e) => e.categoryId === id && monthKey(e.date) === previousMonth))
    // A fixed cost not paid yet this month is expected to match last month's.
    fixed += daysLeft === 0 ? paid : Math.max(paid, lastTime)
  }

  return fixed + flexible + Math.round((flexible / tracked) * daysLeft)
}

/** Why there is no forecast yet, in words for the screen. */
export function noForecastReason(expenses: Expense[], today: string): string {
  if (trackedDays(expenses, today) >= MIN_DAYS_FOR_FORECAST) return 'Needs 3 expenses this month'
  return dayOfMonth(today) < MIN_DAYS_FOR_FORECAST
    ? `Appears from day ${MIN_DAYS_FOR_FORECAST} of the month`
    : 'Needs a week of expenses'
}

export interface MonthSummary {
  spent: number
  /** Last month up to the same day. Null when there is nothing fair to compare with. */
  previous: number | null
  /** Estimate for the whole month. Null until there is a week of data. */
  projected: number | null
}

export function monthSummary(expenses: Expense[], categories: Category[], today: string): MonthSummary {
  const previous = total(lastMonthToDate(expenses, today))
  return {
    spent: total(thisMonth(expenses, today)),
    previous: lastMonthWasTracked(expenses, today) && previous > 0 ? previous : null,
    projected: projectMonthEnd(expenses, categories, today),
  }
}

function budgetInsights({ expenses, categories, today, money }: InsightInput): Insight[] {
  const current = thisMonth(expenses, today)
  const tracked = trackedDays(expenses, today)
  const day = dayOfMonth(today)
  const lastDay = daysInMonth(monthKey(today))
  const daysLeft = lastDay - day
  const budgeted = categories.filter((c) => c.budget > 0)
  const found: Insight[] = []

  for (const category of budgeted) {
    const own = current.filter((e) => e.categoryId === category.id)
    const spent = total(own)
    const base = { id: `budget-${category.id}`, kind: 'budget' as const }

    if (spent > category.budget) {
      found.push({
        ...base,
        severity: 'critical',
        title: `${category.name} is over budget`,
        detail: `${money(spent)} spent of ${money(category.budget)}, ${money(spent - category.budget)} over${
          daysLeft > 0 ? `, with ${plural(daysLeft, 'day')} to go` : ''
        }.`,
      })
      continue
    }
    if (category.fixed) continue

    const daily = tracked >= MIN_DAYS_FOR_FORECAST && own.length >= 3 ? spent / tracked : 0
    const runsOut = daily > 0 ? day + Math.ceil((category.budget - spent) / daily) : Infinity

    if (runsOut > day && runsOut <= lastDay) {
      found.push({
        ...base,
        severity: 'warning',
        title: `${category.name} budget may run out around the ${ordinal(runsOut)}`,
        detail: `${money(spent)} of ${money(category.budget)} used, about ${money(Math.round(daily / 100) * 100)} a day.`,
      })
    } else if (spent >= category.budget * 0.8) {
      found.push({
        ...base,
        severity: 'warning',
        title: `${category.name} has used ${Math.floor((spent / category.budget) * 100)}% of its budget`,
        detail: `${money(category.budget - spent)} left, with ${plural(daysLeft, 'day')} to go.`,
      })
    }
  }

  if (budgeted.length > 0 && found.length === 0 && tracked >= MIN_DAYS_FOR_FORECAST) {
    found.push({
      id: 'budget-on-track',
      kind: 'budget',
      severity: 'good',
      title: 'All budgets are on track',
      detail: `Nothing is over, or heading over, with ${plural(daysLeft, 'day')} to go.`,
    })
  }
  return found
}

function comparisonInsights({ expenses, categories, today, money }: InsightInput): Insight[] {
  // In the first few days a single purchase swings the percentages wildly.
  if (dayOfMonth(today) < 5 || !lastMonthWasTracked(expenses, today)) return []
  const current = thisMonth(expenses, today)
  const previous = lastMonthToDate(expenses, today)
  if (previous.length < 5) return []

  const now = total(current)
  const before = total(previous)
  const lastMonth = monthName(addMonths(monthKey(today), -1))
  const found: Insight[] = []

  const change = Math.round(((now - before) / before) * 100)
  if (Math.abs(change) >= 10) {
    found.push({
      id: 'compare-total',
      kind: 'comparison',
      severity: change > 0 ? 'warning' : 'good',
      title: `Spending is ${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% on ${lastMonth}`,
      detail: `${money(now)} so far, against ${money(before)} by the same day in ${lastMonth}.`,
    })
  }

  const moves = categories
    .map((category) => {
      const own = total(current.filter((e) => e.categoryId === category.id))
      const earlier = previous.filter((e) => e.categoryId === category.id)
      return { category, now: own, before: total(earlier), count: earlier.length }
    })
    .filter(
      (m) =>
        m.now > 0 &&
        m.count >= 3 &&
        Math.abs(m.now - m.before) >= m.before * 0.2 &&
        // Skip big percentages on tiny amounts.
        Math.abs(m.now - m.before) >= now * 0.05,
    )

  const rises = moves.filter((m) => m.now > m.before).sort((a, b) => b.now - b.before - (a.now - a.before)).slice(0, 2)
  const falls = moves.filter((m) => m.now < m.before).sort((a, b) => a.now - a.before - (b.now - b.before)).slice(0, 1)

  for (const move of [...rises, ...falls]) {
    const percent = Math.round((Math.abs(move.now - move.before) / move.before) * 100)
    const up = move.now > move.before
    found.push({
      id: `compare-${move.category.id}`,
      kind: 'comparison',
      severity: up ? 'warning' : 'good',
      title: `${move.category.name} is ${up ? 'up' : 'down'} ${percent}% on ${lastMonth}`,
      detail: `${money(move.now)} so far, against ${money(move.before)} by the same day in ${lastMonth}.`,
    })
  }
  return found
}

/** Purchases in the last 30 days far above what is usual for their category. */
function unusualInsights({ expenses, categories, today, money }: InsightInput): Insight[] {
  const recent = expenses.filter((e) => e.date >= addDays(today, -29) && e.date <= today)
  const recentTotal = total(recent)

  return recent
    .flatMap((expense) => {
      const from = addDays(expense.date, -180)
      const earlier = expenses.filter(
        (o) => o.categoryId === expense.categoryId && o.date < expense.date && o.date >= from,
      )
      if (earlier.length < 5) return []
      const usual = median(earlier.map((o) => o.amount))
      const large = expense.amount > usual * 3 && expense.amount >= recentTotal * 0.05
      return large ? [{ expense, usual }] : []
    })
    .sort((a, b) => b.expense.amount - a.expense.amount)
    .slice(0, 2)
    .map(({ expense, usual }): Insight => {
      const name = categories.find((c) => c.id === expense.categoryId)?.name ?? 'Other'
      return {
        id: `unusual-${expense.id}`,
        kind: 'unusual',
        severity: 'warning',
        title: `Unusually large ${name} expense`,
        detail: `${money(expense.amount)}${expense.note ? ` for ${expense.note}` : ''} on ${shortDate(expense.date)} is ${Math.round(
          expense.amount / usual,
        )}× your usual ${money(usual)}.`,
      }
    })
}

export interface Recurring {
  name: string
  amount: number
}

/** Payments with the same note and a similar amount, about a month apart, and still running. */
export function findRecurring(expenses: Expense[], today: string): Recurring[] {
  const groups = new Map<string, Expense[]>()
  for (const expense of expenses) {
    const key = expense.note.trim().toLowerCase().replace(/\s+/g, ' ')
    if (!key || expense.date > today) continue
    const group = groups.get(key)
    if (group) group.push(expense)
    else groups.set(key, [expense])
  }

  const found: Recurring[] = []
  for (const group of groups.values()) {
    group.sort((a, b) => a.date.localeCompare(b.date))
    const latest = group[group.length - 1]
    if (daysBetween(latest.date, today) > 35) continue

    let length = 1
    let identical = true
    let newer = latest
    for (let i = group.length - 2; i >= 0; i--) {
      const older = group[i]
      const gap = daysBetween(older.date, newer.date)
      if (gap < 25 || gap > 35 || Math.abs(older.amount - latest.amount) > latest.amount * 0.15) break
      if (older.amount !== latest.amount) identical = false
      length++
      newer = older
    }
    // Two payments are enough only when the amount is exactly the same.
    if (length >= 3 || (length === 2 && identical)) found.push({ name: latest.note.trim(), amount: latest.amount })
  }
  return found.sort((a, b) => b.amount - a.amount)
}

function recurringInsights({ expenses, today, money }: InsightInput): Insight[] {
  const found = findRecurring(expenses, today)
  if (found.length === 0) return []
  const listed = found.slice(0, 5).map((r) => `${r.name} ${money(r.amount)}`)
  if (found.length > 5) listed.push(`and ${found.length - 5} more`)
  return [
    {
      id: 'recurring',
      kind: 'recurring',
      severity: 'info',
      title: `${plural(found.length, 'recurring payment')}, about ${money(
        found.reduce((sum, r) => sum + r.amount, 0),
      )} a month`,
      detail: `${listed.join(', ')}.`,
    },
  ]
}

/** Many small purchases in one category that add up. */
function leakInsights({ expenses, categories, today, money }: InsightInput): Insight[] {
  const fixedIds = new Set(categories.filter((c) => c.fixed).map((c) => c.id))
  const flexibleSince = (days: number) => {
    const from = addDays(today, 1 - days)
    return expenses.filter((e) => !fixedIds.has(e.categoryId) && e.date >= from && e.date <= today)
  }
  const history = flexibleSince(90)
  if (history.length < 20) return []

  const small = median(history.map((e) => e.amount))
  const recent = flexibleSince(30)
  const recentTotal = total(recent)

  const biggest = categories
    .map((category) => {
      const list = recent.filter((e) => e.categoryId === category.id && e.amount <= small)
      return { category, count: list.length, sum: total(list) }
    })
    .filter((g) => g.count >= 8 && g.sum >= recentTotal * 0.05)
    .sort((a, b) => b.sum - a.sum)[0]

  if (!biggest) return []
  return [
    {
      id: `leak-${biggest.category.id}`,
      kind: 'leak',
      severity: 'info',
      title: `${biggest.count} small ${biggest.category.name} purchases added up to ${money(biggest.sum)}`,
      detail: `Each was ${money(small)} or less. Together that is ${Math.round(
        (biggest.sum / recentTotal) * 100,
      )}% of your non-fixed spending in the last 30 days.`,
    },
  ]
}

/** Every insight that has enough data behind it, most urgent first. */
export function getInsights(input: InsightInput): Insight[] {
  return [
    ...budgetInsights(input),
    ...comparisonInsights(input),
    ...unusualInsights(input),
    ...recurringInsights(input),
    ...leakInsights(input),
  ].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
}
