'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { AppData, Expense, Notify } from '../types'
import { deleteExpense, restoreExpense, updateExpense } from '../lib/data'
import { longDate, monthAndYear, monthKey } from '../lib/dates'
import { total } from '../lib/insights'
import { useApp } from './AppContext'
import { ExpenseForm, type ExpenseDraft } from './ExpenseForm'
import { ExpenseList } from './ExpenseList'

export function History() {
  const { data, notify } = useApp()
  const { expenses, categories, today, money } = data
  const [month, setMonth] = useState(monthKey(today))
  const [categoryId, setCategoryId] = useState('')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Expense | null>(null)

  // The month being looked at stays listed even after its last expense has moved or gone.
  const picked = month === 'all' ? [] : [month]
  const months = [...new Set([monthKey(today), ...picked, ...expenses.map((e) => monthKey(e.date))])].sort().reverse()
  const needle = query.trim().toLowerCase()
  // A filter on a category that has since been deleted no longer applies.
  const chosen = categories.some((c) => c.id === categoryId) ? categoryId : ''
  const shown = expenses.filter((e) => {
    if (month !== 'all' && monthKey(e.date) !== month) return false
    if (chosen !== '' && e.categoryId !== chosen) return false
    const name = categories.find((c) => c.id === e.categoryId)?.name ?? ''
    return `${e.note} ${name}`.toLowerCase().includes(needle)
  })

  const days = new Map<string, Expense[]>()
  for (const expense of shown) days.set(expense.date, [...(days.get(expense.date) ?? []), expense])

  async function remove(expense: Expense) {
    await deleteExpense(expense.id)
    notify(`Deleted ${money(expense.amount)}`, () => restoreExpense(expense.id))
  }

  return (
    <>
      <div className="filters">
        <label className="field">
          <span>Month</span>
          <select value={month} onChange={(event) => setMonth(event.target.value)}>
            <option value="all">All time</option>
            {months.map((key) => (
              <option key={key} value={key}>
                {monthAndYear(key)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Category</span>
          <select value={chosen} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field grow">
          <span>Search</span>
          <input
            type="search"
            placeholder="Note or category"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>

      <p className="muted">
        {shown.length} {shown.length === 1 ? 'expense' : 'expenses'} · {money(total(shown))}
      </p>

      {shown.length === 0 &&
        (expenses.length === 0 ? (
          <p className="card muted">
            No expenses yet. <Link href="/add">Add your first one</Link>.
          </p>
        ) : (
          <p className="card muted">No expenses match these filters.</p>
        ))}

      {[...days].map(([date, list]) => (
        <section key={date} className="card day">
          <h2>
            <span>{longDate(date)}</span>
            <span>{money(total(list))}</span>
          </h2>
          <ExpenseList
            expenses={list}
            categories={categories}
            money={money}
            onEdit={setEditing}
            onDelete={(expense) => void remove(expense)}
          />
        </section>
      ))}

      {editing && <EditDialog data={data} notify={notify} expense={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

interface EditProps {
  data: AppData
  notify: Notify
  expense: Expense
  onClose: () => void
}

function EditDialog({ data, notify, expense, onClose }: EditProps) {
  const ref = useRef<HTMLDialogElement>(null)
  // Closing the dialog itself, not just removing it, hands focus back to the Edit button.
  const close = () => ref.current?.close()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog || dialog.open) return
    dialog.showModal()
    // Start in the amount field, not on the Cancel button.
    dialog.querySelector('input')?.focus()
  }, [])

  async function update(draft: ExpenseDraft) {
    const { amount, categoryId, date, note, paymentMethod } = expense
    await updateExpense(expense.id, draft)
    close()
    notify('Changes saved', () => updateExpense(expense.id, { amount, categoryId, date, note, paymentMethod }))
  }

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby="edit-title">
      <div className="dialog-head">
        <h2 id="edit-title">Edit expense</h2>
        <button type="button" onClick={close}>
          Cancel
        </button>
      </div>
      <ExpenseForm
        categories={data.categories}
        today={data.today}
        symbol={data.symbol}
        defaultMethod={data.defaultMethod}
        initial={expense}
        onSave={update}
      />
    </dialog>
  )
}
