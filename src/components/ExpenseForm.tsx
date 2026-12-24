'use client'

import { useRef, useState } from 'react'
import { PAYMENT_METHODS, type Category, type Expense, type PaymentMethod } from '../types'
import { parseAmount } from '../lib/money'
import { clip } from '../lib/text'

export interface ExpenseDraft {
  amount: number
  categoryId: string
  date: string
  note: string
  paymentMethod: PaymentMethod
}

interface Props {
  categories: Category[]
  today: string
  symbol: string
  /** Set when changing an existing expense. */
  initial?: Expense
  /** Values read from a receipt, to check before saving. */
  prefill?: Partial<ExpenseDraft>
  defaultMethod: PaymentMethod
  onSave: (draft: ExpenseDraft) => Promise<void>
}

export function ExpenseForm({ categories, today, symbol, initial, prefill, defaultMethod, onSave }: Props) {
  const editing = initial !== undefined
  const start = initial ?? prefill
  const [amount, setAmount] = useState(start?.amount ? String(start.amount / 100) : '')
  const [note, setNote] = useState(start?.note ?? '')
  // Follows today until another day is picked, so the form is still right after midnight.
  const [picked, setPicked] = useState(start?.date)
  const date = picked ?? today
  const [method, setMethod] = useState(start?.paymentMethod ?? defaultMethod)
  const [categoryId, setCategoryId] = useState(start?.categoryId)
  const suggested = editing ? undefined : categories.find((c) => c.id === prefill?.categoryId)
  const [error, setError] = useState('')
  const amountRef = useRef<HTMLInputElement>(null)
  const saving = useRef(false)

  async function save(category: string | undefined) {
    if (saving.current) return
    const minor = parseAmount(amount)
    if (minor === null) {
      setError('Enter an amount above 0, such as 120 or 99.50 (at most 2 decimals).')
      amountRef.current?.focus()
      return
    }
    if (category === undefined) return setError('Tap a category to save.')
    if (!date || date > today) return setError('Pick today or an earlier date.')
    if (date < '2000-01-01') return setError('Check the year of the date.')

    setError('')
    saving.current = true
    try {
      await onSave({ amount: minor, categoryId: category, date, note: clip(note.trim(), 80), paymentMethod: method })
      if (!editing) {
        setAmount('')
        setNote('')
        setPicked(undefined) // the next expense is for today unless another day is picked again
        amountRef.current?.focus()
      }
    } catch {
      setError('That could not be saved. Please try again.')
    } finally {
      saving.current = false
    }
  }

  return (
    <form
      className="expense-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void save(categoryId)
      }}
    >
      <label className="field">
        <span>Amount</span>
        <span className="amount-input">
          <span aria-hidden="true">{symbol}</span>
          <input
            ref={amountRef}
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            placeholder="0"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </span>
      </label>

      <div className="form-row">
        <label className="field">
          <span>Note</span>
          <input
            value={note}
            maxLength={80}
            placeholder="Optional, e.g. Netflix"
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <label className="field">
          <span>Date</span>
          <input
            type="date"
            value={date}
            min="2000-01-01"
            max={today}
            onChange={(event) => setPicked(event.target.value)}
          />
        </label>
      </div>

      <fieldset className="segmented">
        <legend>Paid with</legend>
        {PAYMENT_METHODS.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name="paymentMethod"
              checked={method === option.value}
              onChange={() => setMethod(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className="chips">
        <legend>{editing ? 'Category' : 'Tap a category to save'}</legend>
        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            className="chip"
            aria-pressed={editing ? categoryId === category.id : undefined}
            data-suggested={suggested?.id === category.id || undefined}
            onClick={() => (editing ? setCategoryId(category.id) : void save(category.id))}
          >
            <span aria-hidden="true">{category.icon}</span> {category.name}
          </button>
        ))}
      </fieldset>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {/* When hidden, this button still lets Enter submit, which explains what is missing. */}
      <button
        type="submit"
        className={editing || suggested ? 'primary' : 'visually-hidden'}
        tabIndex={editing || suggested ? 0 : -1}
      >
        {editing ? 'Save changes' : suggested ? `Save to ${suggested.name}` : 'Save'}
      </button>
    </form>
  )
}
