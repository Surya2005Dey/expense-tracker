// Demo data for trying the insights without weeks of typing. The same "today"
// always gives the same rows.

import type { Category, NewExpense, PaymentMethod } from '../types'
import { addDays, addMonths, dayOfMonth, monthKey } from './dates'

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function generateSample(today: string, categories: Category[], currency: string) {
  const random = seeded(7)
  // Amounts below are written in rupees and shrunk for currencies with bigger units.
  const scale = currency === 'INR' || currency === 'JPY' ? 1 : 0.05
  const minor = (units: number) => Math.max(1, Math.round(units * scale)) * 100
  const between = (low: number, high: number) => low + Math.round((random() * (high - low)) / 10) * 10

  const categoryId = (name: string) =>
    (categories.find((c) => c.name === name) ?? categories.find((c) => c.name === 'Other') ?? categories[0]).id

  const expenses: NewExpense[] = []
  const add = (date: string, category: string, units: number, note: string, paymentMethod: PaymentMethod) => {
    expenses.push({
      date,
      categoryId: categoryId(category),
      amount: minor(units),
      note,
      paymentMethod,
      // Local midnight (a date-time without "Z" is local), so sample rows never
      // list above something added today.
      createdAt: Date.parse(`${date}T00:00:00`) + expenses.length,
      sample: true,
    })
  }

  const month = monthKey(today)
  const start = `${addMonths(month, -3)}-01`
  for (let date = start; date <= today; date = addDays(date, 1)) {
    const day = dayOfMonth(date)
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
    const inThisMonth = monthKey(date) === month

    if (day === 1) add(date, 'Rent', 12000, 'House rent', 'bank')
    if (day === 3) add(date, 'Entertainment', 649, 'Netflix', 'card')
    if (day === 5) add(date, 'Bills', between(1100, 1600), 'Electricity', 'upi')
    if (day === 8) add(date, 'Bills', 799, 'Internet', 'upi')
    if (day === 12) add(date, 'Entertainment', 119, 'Spotify', 'card')

    if (random() < 0.85) add(date, 'Food', between(30, 90), 'Chai and snacks', 'cash')
    if (random() < 0.4) add(date, 'Food', between(60, 120), 'Coffee', 'upi')
    if (random() < 0.45) add(date, 'Food', between(140, 260), 'Lunch', 'upi')
    // Ordering in more often this month is what the comparison should notice.
    if (random() < (inThisMonth ? 0.35 : 0.1)) add(date, 'Food', between(260, 600), 'Food delivery', 'card')
    if (weekday >= 1 && weekday <= 5 && random() < 0.6) add(date, 'Transport', between(40, 120), 'Metro', 'upi')
    if (random() < 0.12) add(date, 'Transport', between(90, 220), 'Auto', 'cash')
    if (weekday === 6) add(date, 'Groceries', between(900, 1600), 'Weekly groceries', 'card')
    if (day === 7 || day === 21) add(date, 'Shopping', between(700, 1600), 'Household items', 'card')
    if (random() < 0.04) add(date, 'Entertainment', between(300, 700), 'Movie', 'upi')
    if (random() < 0.03) add(date, 'Health', between(150, 600), 'Medicines', 'cash')
  }
  add(addDays(today, -4), 'Shopping', 6500, 'Headphones', 'card')

  return { expenses, budgets: sampleBudgets(today, categories, expenses, scale) }
}

/** Budgets chosen so the demo shows one over, one heading over and two on track. */
function sampleBudgets(today: string, categories: Category[], expenses: NewExpense[], scale: number) {
  const month = monthKey(today)
  const previous = addMonths(month, -1)
  const day = dayOfMonth(today)
  const step = scale === 1 ? 10_000 : 500
  const round = (value: number) => Math.round(value / step) * step
  const budgets: Record<string, number> = {}

  for (const category of categories) {
    const sumFor = (key: string) =>
      expenses
        .filter((e) => e.categoryId === category.id && monthKey(e.date) === key)
        .reduce((sum, e) => sum + e.amount, 0)
    const spent = sumFor(month)
    const before = sumFor(previous)

    if (category.name === 'Food') {
      // Halfway between what is spent and where this pace ends up.
      const daysLeft = Math.max(0, 31 - day)
      budgets[category.id] = round(spent + (spent / day) * daysLeft * 0.4)
    } else if (category.name === 'Shopping') {
      budgets[category.id] = round((spent || before) * 0.8)
    } else if (category.name === 'Groceries' || category.name === 'Transport') {
      budgets[category.id] = round(Math.max(spent, before) * 1.5)
    } else if (category.name === 'Rent') {
      budgets[category.id] = before
    }
  }
  return budgets
}
