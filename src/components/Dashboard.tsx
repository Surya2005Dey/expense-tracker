'use client'

import Link from 'next/link'
import { addMonths, monthKey, monthName } from '../lib/dates'
import { lastMonthWasTracked, monthSummary, noForecastReason, thisMonth, total } from '../lib/insights'
import { useApp } from './AppContext'
import { BudgetMeters } from './BudgetMeters'
import { CategoryBars } from './CategoryBars'
import { ExpenseList } from './ExpenseList'
import { InsightList } from './InsightList'
import { TrendChart } from './TrendChart'

export function Dashboard() {
  const { data, insights, loadSample } = useApp()
  const { expenses, categories, today, money } = data

  if (expenses.length === 0) {
    return (
      <section className="card empty">
        <h2>See where your money goes</h2>
        <p className="muted">Add your first expense. Insights appear as your history grows.</p>
        <div className="button-row">
          <Link className="primary" href="/add">
            Add an expense
          </Link>
          <button type="button" onClick={() => void loadSample()}>
            Try it with sample data
          </button>
        </div>
      </section>
    )
  }

  const { spent, previous, projected } = monthSummary(expenses, categories, today)
  const month = monthName(monthKey(today))
  const lastMonth = monthName(addMonths(monthKey(today), -1))
  const current = thisMonth(expenses, today)

  const budgeted = categories.filter((c) => c.budget > 0)
  const budgetTotal = budgeted.reduce((sum, c) => sum + c.budget, 0)
  const budgetLeft = budgetTotal - total(current.filter((e) => budgeted.some((c) => c.id === e.categoryId)))
  const change = previous === null ? null : Math.round(((spent - previous) / previous) * 100)

  return (
    <>
      <div className="stats">
        <section className="card stat">
          <h2>Spent in {month}</h2>
          <p className="hero">{money(spent)}</p>
          {change === null ? (
            <p className="muted">
              {lastMonthWasTracked(expenses, today)
                ? `Nothing was spent by this day in ${lastMonth}`
                : 'A comparison appears once a full month is recorded.'}
            </p>
          ) : change === 0 ? (
            <p className="muted">About the same as by this day in {lastMonth}</p>
          ) : (
            <p className={change > 0 ? 'delta-bad' : 'delta-good'}>
              {change > 0 ? '▲' : '▼'} {Math.abs(change)}% {change > 0 ? 'more' : 'less'} than by this day in {lastMonth}
            </p>
          )}
        </section>

        <section className="card stat">
          <h2>Projected for {month}</h2>
          <p className="value">{projected === null ? '–' : money(Math.round(projected / 100) * 100)}</p>
          <p className="muted">
            {projected === null ? noForecastReason(expenses, today) : 'At your daily pace so far'}
          </p>
        </section>

        <section className="card stat">
          <h2>Budget left</h2>
          {budgetTotal === 0 ? (
            <>
              <p className="value">–</p>
              <p className="muted">
                <Link href="/settings">Set a budget</Link>
              </p>
            </>
          ) : (
            <>
              <p className="value">{money(Math.max(0, budgetLeft))}</p>
              <p className={budgetLeft < 0 ? 'delta-bad' : 'muted'}>
                {budgetLeft < 0 ? `✕ ${money(-budgetLeft)} over ` : 'of '}
                {money(budgetTotal)} budgeted
              </p>
            </>
          )}
        </section>
      </div>

      <div className="grid">
        <section className="card">
          <h2>Where it went in {month}</h2>
          <CategoryBars expenses={current} categories={categories} money={money} />
        </section>

        <section className="card">
          <h2>Running total by day</h2>
          <TrendChart expenses={expenses} today={today} money={money} />
        </section>

        <section className="card">
          <h2>Insights</h2>
          {insights.length === 0 ? (
            <p className="muted">Nothing to report yet. Keep adding expenses.</p>
          ) : (
            <>
              <InsightList insights={insights.slice(0, 3)} />
              <p className="more">
                <Link href="/insights">See all insights ({insights.length})</Link>
              </p>
            </>
          )}
        </section>

        {budgeted.length > 0 && (
          <section className="card">
            <h2>Budgets in {month}</h2>
            <BudgetMeters expenses={current} categories={categories} money={money} />
          </section>
        )}

        <section className="card wide">
          <h2>Recent</h2>
          <ExpenseList expenses={expenses.slice(0, 5)} categories={categories} money={money} showDate />
          <p className="more">
            <Link href="/history">See all expenses</Link>
          </p>
        </section>
      </div>
    </>
  )
}
