// What gets sent for the AI summary: this month's totals and biggest expenses,
// not the whole history.

import type { Category, Expense } from '../../types'
import { monthAndYear, monthKey } from '../dates'
import { getInsights, lastMonthToDate, monthSummary, thisMonth, total } from '../insights'
import type { SummaryRequest } from './types'

const units = (minor: number) => minor / 100

export function buildSummaryRequest(
  expenses: Expense[],
  categories: Category[],
  today: string,
  currency: string,
  money: (minor: number) => string,
): SummaryRequest {
  const summary = monthSummary(expenses, categories, today)
  const current = thisMonth(expenses, today)
  const previous = lastMonthToDate(expenses, today)
  const comparable = summary.previous !== null
  const name = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Other'

  return {
    month: monthAndYear(monthKey(today)),
    today,
    currency,
    spent: units(summary.spent),
    lastMonthSameDays: summary.previous === null ? null : units(summary.previous),
    projectedForMonth: summary.projected === null ? null : Math.round(units(summary.projected)),
    categories: categories
      .map((category) => ({
        name: category.name,
        spent: units(total(current.filter((e) => e.categoryId === category.id))),
        lastMonthSameDays: comparable ? units(total(previous.filter((e) => e.categoryId === category.id))) : null,
        budget: category.budget > 0 ? units(category.budget) : null,
      }))
      .filter((c) => c.spent > 0 || c.budget !== null || (c.lastMonthSameDays ?? 0) > 0),
    largest: [...current]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5)
      .map((e) => ({ date: e.date, category: name(e.categoryId), amount: units(e.amount), note: e.note })),
    insights: getInsights({ expenses, categories, today, money })
      .slice(0, 6)
      .map(({ title, detail }) => ({ title, detail })),
  }
}
