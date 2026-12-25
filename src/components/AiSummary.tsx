'use client'

// A short written summary of the month from Claude. Only asked for on a button
// press, and the last one is kept on this device.

import { useEffect, useState } from 'react'
import { aiStatus, requestSummary } from '../lib/ai/client'
import { buildSummaryRequest } from '../lib/ai/summary-data'
import type { AiStatus } from '../lib/ai/types'
import { AI_SUMMARY_KEY } from '../lib/data'
import { monthKey, monthName, shortDate } from '../lib/dates'
import { useApp } from './AppContext'
import { useAccount } from './AccountProvider'

interface Saved {
  month: string
  writtenOn: string
  text: string
}

function loadSaved(month: string): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(AI_SUMMARY_KEY) ?? 'null') as Saved | null
    return saved?.month === month ? saved : null
  } catch {
    return null
  }
}

export function AiSummary() {
  const { data } = useApp()
  const { account } = useAccount()
  const month = monthKey(data.today)
  const [status, setStatus] = useState<AiStatus | null>(null)
  const [saved, setSaved] = useState(() => loadSaved(month))
  const [writing, setWriting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    aiStatus()
      .then((next) => current && setStatus(next))
      .catch((problem: Error) => current && setStatus({ available: false, message: problem.message }))
    return () => {
      current = false
    }
  }, [account?.id])

  const hasData = data.expenses.some((e) => monthKey(e.date) === month)

  async function write() {
    setWriting(true)
    setError('')
    try {
      const { expenses, categories, today, currency, money } = data
      const text = await requestSummary(buildSummaryRequest(expenses, categories, today, currency, money))
      const next = { month, writtenOn: today, text }
      localStorage.setItem(AI_SUMMARY_KEY, JSON.stringify(next))
      setSaved(next)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The summary could not be written.')
    } finally {
      setWriting(false)
    }
  }

  return (
    <section className="card">
      <h2>{monthName(month)} in a few words</h2>
      {saved && (
        <>
          <Summary text={saved.text} />
          <p className="muted">Written by Claude on {shortDate(saved.writtenOn)}. It can make mistakes.</p>
        </>
      )}
      {status === null ? (
        <p className="muted">Checking whether AI is set up…</p>
      ) : !status.available ? (
        <p className="muted">The AI summary is off. {status.message}</p>
      ) : (
        <>
          <p className="muted">
            Sends this month’s totals, budgets, insights and five largest expenses, including their notes, to
            Anthropic.
          </p>
          <div className="button-row">
            <button type="button" className="primary" disabled={writing || !hasData} onClick={() => void write()}>
              {writing ? 'Writing…' : saved ? 'Write it again' : 'Summarise this month'}
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}

/** Shows lines that start with "- " as a list. */
function Summary({ text }: { text: string }) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
  const bullets = lines.filter((line) => /^[-•*] /.test(line))
  const rest = lines.filter((line) => !/^[-•*] /.test(line))
  return (
    <div className="summary">
      {rest.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {bullets.length > 0 && (
        <ul>
          {bullets.map((line) => (
            <li key={line}>{line.slice(2)}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
