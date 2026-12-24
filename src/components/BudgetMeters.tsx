import type { Category, Expense } from '../types'
import { total } from '../lib/insights'

interface Props {
  expenses: Expense[]
  categories: Category[]
  money: (minor: number) => string
}

export function BudgetMeters({ expenses, categories, money }: Props) {
  return (
    <ul className="meters">
      {categories
        .filter((category) => category.budget > 0)
        .map((category) => {
          const spent = total(expenses.filter((e) => e.categoryId === category.id))
          const ratio = spent / category.budget
          // A fixed cost such as rent is meant to use its whole budget.
          const state = ratio > 1 ? 'over' : ratio >= 0.8 && !category.fixed ? 'near' : 'ok'
          const summary = `${money(spent)} of ${money(category.budget)}`
          return (
            <li key={category.id} className={`meter meter-${state}`}>
              <div className="meter-head">
                <span>
                  <span aria-hidden="true">{category.icon}</span> {category.name}
                </span>
                <span className="meter-figure">{summary}</span>
              </div>
              <div
                className="meter-track"
                role="meter"
                aria-label={`${category.name} budget`}
                aria-valuemin={0}
                aria-valuemax={category.budget / 100}
                aria-valuenow={Math.min(spent, category.budget) / 100}
                aria-valuetext={summary}
              >
                <div className="meter-fill" style={{ width: `${Math.min(100, ratio * 100)}%` }} />
              </div>
              {state !== 'ok' && (
                <p className="meter-status">
                  <span className="status-icon" aria-hidden="true">
                    {state === 'over' ? '✕' : '!'}
                  </span>
                  {state === 'over' ? `Over by ${money(spent - category.budget)}` : 'Close to the limit'}
                </p>
              )}
            </li>
          )
        })}
    </ul>
  )
}
