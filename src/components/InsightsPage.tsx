'use client'

import { AiSummary } from './AiSummary'
import { useApp } from './AppContext'
import { InsightList } from './InsightList'

export function InsightsPage() {
  const { insights } = useApp()

  return (
    <>
    <section className="card">
      <h2>Insights</h2>
      {insights.length > 0 ? (
        <InsightList insights={insights} />
      ) : (
        <p className="muted">
          Nothing to report yet. Forecasts need a week of expenses, and comparisons need last month's.
        </p>
      )}

      <details className="rules">
        <summary>How these are worked out</summary>
        <ul>
          <li>Month comparison: this month up to today against the same days of last month.</li>
          <li>Budget forecast: your average per day so far, carried to the end of the month.</li>
          <li>Unusual expense: more than 3× your typical (median) amount in that category.</li>
          <li>Recurring payment: the same note and a similar amount, about a month apart.</li>
          <li>Small purchases: many below-typical amounts in one category that add up.</li>
        </ul>
      </details>
    </section>
    <AiSummary />
    </>
  )
}
