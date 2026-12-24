'use client'

import { useState } from 'react'
import { toCSV } from '../lib/csv'
import {
  addCategory,
  deleteAllExpenses,
  deleteCategory,
  removeSampleData,
  restoreCategory,
  setCurrency,
  updateCategory,
} from '../lib/data'
import { CURRENCIES, parseAmount } from '../lib/money'
import { characters } from '../lib/text'
import type { Category, Notify } from '../types'
import { useApp } from './AppContext'
import { CsvImport } from './CsvImport'
import { SyncCard } from './SyncCard'
import { useSync } from './SyncProvider'

export function Settings() {
  const { data, notify, loadSample } = useApp()
  const { expenses, categories, currency, today } = data
  const { email } = useSync()
  const [confirming, setConfirming] = useState(false)
  const hasSample = expenses.some((e) => e.sample)

  function exportCsv() {
    // The leading mark tells Excel the file is UTF-8.
    const blob = new Blob(['\uFEFF', toCSV(expenses, categories)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `expenses-${today}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function deleteAll() {
    if (!confirming) return setConfirming(true)
    setConfirming(false)
    const undo = await deleteAllExpenses()
    notify('All expenses deleted', undo)
  }

  return (
    <>
      <section className="card">
        <h2>Categories and monthly budgets</h2>
        <p className="muted">
          Leave a budget empty for none. Mark rent and bills as fixed so forecasts count them once. A category with
          expenses cannot be deleted.
        </p>
        <ul className="category-rows">
          {categories.map((category) => (
            <CategoryRow
              key={category.id}
              category={category}
              categories={categories}
              inUse={expenses.some((e) => e.categoryId === category.id)}
              notify={notify}
            />
          ))}
        </ul>
        <AddCategory categories={categories} />
      </section>

      <section className="card">
        <h2>Currency</h2>
        <select aria-label="Currency" value={currency} onChange={(event) => void setCurrency(event.target.value)}>
          {CURRENCIES.map((code) => (
            <option key={code}>{code}</option>
          ))}
        </select>
        <p className="muted">Changes the symbol only. Amounts are not converted.</p>
      </section>

      <SyncCard />

      <CsvImport />

      <section className="card">
        <h2>Your data</h2>
        <p className="muted">
          {email
            ? 'Expenses are saved on this device and copied to your account.'
            : 'Expenses are saved only in this browser. Clearing its site data erases them, so export a copy now and then.'}
        </p>
        <div className="button-row">
          <button type="button" onClick={exportCsv} disabled={expenses.length === 0}>
            Export CSV
          </button>
          {hasSample ? (
            <button type="button" onClick={() => void removeSampleData()}>
              Remove sample data
            </button>
          ) : (
            <button type="button" onClick={() => void loadSample()}>
              Load sample data
            </button>
          )}
          <button
            type="button"
            className="danger"
            disabled={expenses.length === 0}
            onClick={() => void deleteAll()}
            onBlur={() => setConfirming(false)}
          >
            {confirming
              ? `Click again to delete every expense${email ? ' on all your devices' : ''}`
              : 'Delete all expenses'}
          </button>
        </div>
      </section>
    </>
  )
}

interface RowProps {
  category: Category
  categories: Category[]
  inUse: boolean
  notify: Notify
}

function CategoryRow({ category, categories, inUse, notify }: RowProps) {
  const savedBudget = category.budget ? String(category.budget / 100) : ''
  const [name, setName] = useState(category.name)
  const [budget, setBudget] = useState(savedBudget)
  const [problem, setProblem] = useState('')

  // When a saved value changes, here or on another device, that box starts again from it.
  // The other box keeps what is being typed, and the row keeps keyboard focus.
  const [saved, setSaved] = useState({ name: category.name, budget: savedBudget })
  if (saved.name !== category.name || saved.budget !== savedBudget) {
    setSaved({ name: category.name, budget: savedBudget })
    if (saved.name !== category.name) setName(category.name)
    if (saved.budget !== savedBudget) setBudget(savedBudget)
  }

  async function saveName() {
    const next = name.trim()
    const taken = categories.some((c) => c.id !== category.id && c.name.toLowerCase() === next.toLowerCase())
    if (!next || taken) {
      setName(category.name)
      return setProblem(next ? `There is already a category called ${next}.` : 'A category needs a name.')
    }
    setProblem('')
    if (next !== category.name) await updateCategory(category.id, { name: next })
  }

  async function saveBudget() {
    const text = budget.trim()
    const next = text === '' || Number(text) === 0 ? 0 : parseAmount(text)
    if (next === null) {
      setBudget(savedBudget)
      return setProblem('A budget is an amount such as 5000, or empty for none.')
    }
    setProblem('')
    if (next !== category.budget) await updateCategory(category.id, { budget: next })
  }

  async function remove() {
    await deleteCategory(category.id)
    notify(`Deleted ${category.name}`, () => restoreCategory(category.id))
  }

  return (
    <li>
      <span aria-hidden="true">{category.icon}</span>
      <input
        aria-label={`Name of ${category.name}`}
        value={name}
        maxLength={24}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => void saveName()}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
      <input
        aria-label={`Monthly budget for ${category.name}`}
        inputMode="decimal"
        placeholder="No budget"
        value={budget}
        onChange={(event) => setBudget(event.target.value)}
        onBlur={() => void saveBudget()}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={category.fixed}
          onChange={(event) => void updateCategory(category.id, { fixed: event.target.checked })}
        />
        Fixed cost
      </label>
      <button
        type="button"
        aria-label={`Delete ${category.name}`}
        title={inUse ? 'Has expenses, so it cannot be deleted' : 'Delete category'}
        disabled={inUse || categories.length === 1}
        onClick={() => void remove()}
      >
        Delete
      </button>
      {problem && (
        <p className="form-error row-error" role="alert">
          {problem}
        </p>
      )}
    </li>
  )
}

function AddCategory({ categories }: { categories: Category[] }) {
  const [icon, setIcon] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  async function add() {
    const next = name.trim()
    if (!next) return setError('Give the category a name.')
    if (categories.some((c) => c.name.toLowerCase() === next.toLowerCase())) {
      return setError('That category already exists.')
    }
    await addCategory({ name: next, icon: characters(icon.trim())[0] ?? '🏷️' })
    setIcon('')
    setName('')
    setError('')
  }

  return (
    <form
      className="add-category"
      onSubmit={(event) => {
        event.preventDefault()
        void add()
      }}
    >
      <input
        className="icon-input"
        aria-label="Emoji for the new category"
        placeholder="🏷️"
        maxLength={16}
        value={icon}
        onChange={(event) => setIcon(event.target.value)}
      />
      <input
        aria-label="Name of the new category"
        placeholder="New category"
        maxLength={24}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <button type="submit">Add category</button>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
