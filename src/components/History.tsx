'use client'

import { useEffect, useRef, useState } from 'react'
import type { AppData, Expense } from '../types'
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

  const months = [...new Set([monthKey(today), ...expenses.map((e) => monthKey(e.date))])].sort().reverse()
  const needle = query.trim().toLowerCase()
  const shown = expenses.filter((e) => {
    if (month !== 'all' && monthKey(e.date) !== month) return false
    if (categoryId !== '' && e.categoryId !== categoryId) return false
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
          <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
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

      {shown.length === 0 && <p className="card muted">No expenses match these filters.</p>}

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

      {editing && <EditDialog data={data} expense={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function EditDialog({ data, expense, onClose }: { data: AppData; expense: Expense; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog || dialog.open) return
    dialog.showModal()
    // Start in the amount field, not on the Cancel button.
    dialog.querySelector('input')?.focus()
  }, [])

  async function update(draft: ExpenseDraft) {
    await updateExpense(expense.id, draft)
    onClose()
  }

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby="edit-title">
      <div className="dialog-head">
        <h2 id="edit-title">Edit expense</h2>
        <button type="button" onClick={onClose}>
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
