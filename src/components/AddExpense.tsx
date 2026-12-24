'use client'

import { useState } from 'react'
import { addExpense, deleteExpense } from '../lib/data'
import { shortDate } from '../lib/dates'
import { useApp } from './AppContext'
import { ExpenseForm, type ExpenseDraft } from './ExpenseForm'
import { ExpenseList } from './ExpenseList'
import { ReceiptScanner } from './ReceiptScanner'

export function AddExpense() {
  const { data, notify } = useApp()
  const { expenses, categories, today, money, symbol, defaultMethod } = data
  const latest = [...expenses].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5)
  // A scanned receipt starts the form again, filled in.
  const [scan, setScan] = useState<{ id: number; draft: Partial<ExpenseDraft> } | null>(null)

  async function add(draft: ExpenseDraft) {
    const id = await addExpense(draft)
    localStorage.setItem('lastPayment', draft.paymentMethod)
    // Ask the browser not to clear this data when space runs low.
    if (expenses.length === 0) void navigator.storage?.persist?.()
    const name = categories.find((c) => c.id === draft.categoryId)?.name
    const when = draft.date === today ? '' : ` on ${shortDate(draft.date)}`
    notify(`Added ${money(draft.amount)} to ${name}${when}`, () => deleteExpense(id))
    setScan(null)
  }

  return (
    <>
      <section className="card">
        <h2>Add an expense</h2>
        <ReceiptScanner filled={scan !== null} onRead={(draft) => setScan({ id: Date.now(), draft })} />
        <ExpenseForm
          key={scan?.id ?? 0}
          categories={categories}
          today={today}
          symbol={symbol}
          defaultMethod={defaultMethod}
          prefill={scan?.draft}
          onSave={add}
        />
      </section>

      {latest.length > 0 && (
        <section className="card">
          <h2>Last added</h2>
          <ExpenseList expenses={latest} categories={categories} money={money} showDate />
        </section>
      )}
    </>
  )
}
