import type { Category, Expense } from '../types'
import { PAYMENT_METHODS } from '../types'
import { shortDate } from '../lib/dates'

interface Props {
  expenses: Expense[]
  categories: Category[]
  money: (minor: number) => string
  /** Show each row's date; leave off when rows are already grouped by day. */
  showDate?: boolean
  onEdit?: (expense: Expense) => void
  onDelete?: (expense: Expense) => void
}

export function ExpenseList({ expenses, categories, money, showDate, onEdit, onDelete }: Props) {
  return (
    <ul className="expense-list">
      {expenses.map((expense) => {
        const category = categories.find((c) => c.id === expense.categoryId)
        const name = category?.name ?? 'Other'
        const paid = PAYMENT_METHODS.find((m) => m.value === expense.paymentMethod)?.label
        const title = expense.note || name
        const details = [expense.note ? name : null, paid, showDate ? shortDate(expense.date) : null]
        return (
          <li key={expense.id}>
            <span className="expense-icon" aria-hidden="true">
              {category?.icon ?? '📦'}
            </span>
            <span className="expense-text">
              <span className="expense-title">{title}</span>
              <span className="muted">{details.filter(Boolean).join(' · ')}</span>
            </span>
            <span className="expense-amount">{money(expense.amount)}</span>
            {(onEdit || onDelete) && (
              <span className="expense-actions">
                {onEdit && (
                  <button type="button" onClick={() => onEdit(expense)} aria-label={`Edit ${title}`}>
                    Edit
                  </button>
                )}
                {onDelete && (
                  <button type="button" onClick={() => onDelete(expense)} aria-label={`Delete ${title}`}>
                    Delete
                  </button>
                )}
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
