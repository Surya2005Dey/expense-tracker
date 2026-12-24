'use client'

// Choose a file, check which column is which, preview, then import. Nothing is
// saved before the last step, and it can be undone.

import { useState } from 'react'
import {
  defaultSettings,
  planImport,
  readSheet,
  remap,
  type Direction,
  type Field,
  type ImportSettings,
  type Sheet,
} from '../lib/csv-import'
import { applyImport } from '../lib/data'
import { shortDate } from '../lib/dates'
import type { DateOrder } from '../lib/parse-date'
import { useApp } from './AppContext'

const COLUMNS: [Field, string][] = [
  ['date', 'Date'],
  ['amount', 'Amount'],
  ['debit', 'Money out'],
  ['credit', 'Money in'],
  ['kind', 'Debit or credit'],
  ['note', 'Note'],
  ['category', 'Category'],
  ['payment', 'Paid with'],
]

export function CsvImport() {
  const { data, notify } = useApp()
  const { expenses, categories, today, currency, money, defaultMethod } = data
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [settings, setSettings] = useState<ImportSettings | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const plan = sheet && settings ? planImport(sheet, settings, categories, expenses) : null

  async function choose(file: File) {
    setError('')
    if (file.size > 5_000_000) return setError('That file is very large. Export a shorter date range.')
    const next = readSheet(await file.text())
    if (next.rows.length === 0) return setError('No rows were found in that file.')
    setSheet(next)
    setSettings(defaultSettings(next, today, currency, defaultMethod))
  }

  function close() {
    setSheet(null)
    setSettings(null)
  }

  async function run() {
    if (!plan) return
    setBusy(true)
    try {
      const count = plan.ready.length
      const undo = await applyImport(plan)
      close()
      notify(`Imported ${count} ${count === 1 ? 'expense' : 'expenses'}`, undo)
    } catch {
      setError('The import failed and nothing was saved. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const change = (changes: Partial<ImportSettings>) => setSettings((old) => old && { ...old, ...changes })
  const signed =
    settings && settings.mapping.amount >= 0 && settings.mapping.debit < 0 && settings.mapping.kind < 0

  return (
    <section className="card">
      <h2>Import from CSV</h2>
      <p className="muted">
        A bank statement, a spreadsheet, or this app’s own export. Nothing is saved until you confirm.
      </p>
      <div className="button-row">
        <label className="file-button">
          <span>Choose a CSV file</span>
          <input
            type="file"
            accept=".csv,.tsv,.txt,text/csv"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void choose(file)
            }}
          />
        </label>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {sheet && settings && plan && (
        <div className="import">
          <h3>Which column is which?</h3>
          <div className="column-map">
            {COLUMNS.map(([field, label]) => (
              <label key={field} className="field">
                <span>{label}</span>
                <select
                  value={settings.mapping[field]}
                  onChange={(event) => {
                    const mapping = { ...settings.mapping, [field]: Number(event.target.value) }
                    setSettings(remap(sheet, settings, mapping, currency))
                  }}
                >
                  <option value={-1}>Not in file</option>
                  {sheet.header.map((name, index) => (
                    <option key={index} value={index}>
                      {name || `Column ${index + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          <div className="import-options">
            <label className="field">
              <span>Dates are written</span>
              <select
                value={settings.dateOrder}
                onChange={(event) => change({ dateOrder: event.target.value as DateOrder })}
              >
                <option value="dmy">Day first (31/12)</option>
                <option value="mdy">Month first (12/31)</option>
              </select>
            </label>
            {signed && (
              <label className="field">
                <span>Spending is</span>
                <select
                  value={settings.direction}
                  onChange={(event) => change({ direction: event.target.value as Direction })}
                >
                  <option value="all">Every amount</option>
                  <option value="negative">Only negative amounts</option>
                  <option value="positive">Only positive amounts</option>
                </select>
              </label>
            )}
            <label className="check">
              <input
                type="checkbox"
                checked={settings.skipDuplicates}
                onChange={(event) => change({ skipDuplicates: event.target.checked })}
              />
              Skip expenses already here
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={settings.createCategories}
                onChange={(event) => change({ createCategories: event.target.checked })}
              />
              Add new categories from the file
            </label>
          </div>

          <p role="status">
            <strong>{plan.ready.length} to import</strong>
            {plan.duplicates > 0 &&
              ` · ${plan.duplicates} already here${settings.skipDuplicates ? ' (skipped)' : ''}`}
            {plan.skipped > 0 && ` · ${plan.skipped} money in (skipped)`}
            {plan.problems.length > 0 && ` · ${plan.problems.length} could not be read`}
          </p>
          {plan.newCategories.length > 0 && (
            <p className="muted">New categories: {plan.newCategories.join(', ')}</p>
          )}

          {plan.ready.length > 0 && (
            <div className="table-scroll">
              <table>
                <caption className="visually-hidden">The first rows to be imported</caption>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Note</th>
                    <th>Category</th>
                    <th className="number">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.ready.slice(0, 5).map((row) => (
                    <tr key={row.line}>
                      <td>{shortDate(row.date)}</td>
                      <td>{row.note || '–'}</td>
                      <td>{row.newCategory ?? categories.find((c) => c.id === row.categoryId)?.name}</td>
                      <td className="number">{money(row.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {plan.problems.length > 0 && (
            <details className="rules">
              <summary>Rows that could not be read</summary>
              <ul>
                {plan.problems.slice(0, 10).map((problem) => (
                  <li key={problem.line}>
                    Line {problem.line}: {problem.reason}
                  </li>
                ))}
                {plan.problems.length > 10 && <li>and {plan.problems.length - 10} more</li>}
              </ul>
            </details>
          )}

          <div className="button-row">
            <button type="button" className="primary" disabled={busy || plan.ready.length === 0} onClick={() => void run()}>
              Import {plan.ready.length} {plan.ready.length === 1 ? 'expense' : 'expenses'}
            </button>
            <button type="button" onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
