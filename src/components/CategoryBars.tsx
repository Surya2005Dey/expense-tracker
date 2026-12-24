import type { Category, Expense } from '../types'
import { total } from '../lib/insights'

interface Props {
  expenses: Expense[]
  categories: Category[]
  money: (minor: number) => string
}

/** Ranked bars, largest first. One colour, since the names already say which is which. */
export function CategoryBars({ expenses, categories, money }: Props) {
  const rows = categories
    .map((category) => ({ category, amount: total(expenses.filter((e) => e.categoryId === category.id)) }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount)

  if (rows.length === 0) return <p className="muted">Nothing spent yet this month.</p>

  const largest = rows[0].amount
  const all = total(expenses)

  return (
    <ul className="bars">
      {rows.map(({ category, amount }) => (
        <li key={category.id} title={`${category.name}: ${money(amount)}, ${Math.round((amount / all) * 100)}% of this month`}>
          <span className="bar-name">
            <span aria-hidden="true">{category.icon}</span> {category.name}
          </span>
          <span className="bar-plot" aria-hidden="true">
            <span className="bar-fill" style={{ width: `${Math.max(1, (amount / largest) * 100)}%` }} />
          </span>
          <span className="bar-value">{money(amount)}</span>
        </li>
      ))}
    </ul>
  )
}
