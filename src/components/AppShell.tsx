'use client'

// The header, navigation and undo message around every page, and the data they share.

import { useLiveQuery } from 'dexie-react-hooks'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { db } from '../db'
import { loadSampleData, readCategories, readExpenses } from '../lib/data'
import { toISODate } from '../lib/dates'
import { getInsights } from '../lib/insights'
import { currencySymbol, formatMoney, guessCurrency } from '../lib/money'
import type { AppData, Notify, PaymentMethod } from '../types'
import { AppContext } from './AppContext'
import { SyncProvider } from './SyncProvider'
import { Toast, type ToastState } from './Toast'

const TABS = [
  { href: '/', label: 'Dashboard' },
  { href: '/add', label: '+ Add' },
  { href: '/history', label: 'History' },
  { href: '/insights', label: 'Insights' },
  { href: '/settings', label: 'Settings' },
]

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [toast, setToast] = useState<ToastState | null>(null)
  const closeToast = useCallback(() => setToast(null), [])
  const notify = useCallback<Notify>((message, undo) => setToast({ id: Date.now(), message, undo }), [])

  return (
    <SyncProvider>
      <div className="app">
        <header>
          <h1>Expense Tracker</h1>
          <nav aria-label="Main">
            {TABS.map(({ href, label }) => (
              <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>
                {label}
              </Link>
            ))}
          </nav>
        </header>
        <main>
          <DataProvider notify={notify}>{children}</DataProvider>
        </main>
        <Toast toast={toast} onClose={closeToast} />
      </div>
    </SyncProvider>
  )
}

/** Pages appear once the data has been read from the browser's database. */
function DataProvider({ notify, children }: { notify: Notify; children: ReactNode }) {
  const expenses = useLiveQuery(() => readExpenses())
  const categories = useLiveQuery(() => readCategories())
  const currency = useLiveQuery(async () => (await db.settings.get('currency'))?.value ?? guessCurrency())
  const today = toISODate(new Date())

  const insights = useMemo(
    () =>
      expenses && categories && currency
        ? getInsights({ expenses, categories, today, money: (minor) => formatMoney(minor, currency) })
        : [],
    [expenses, categories, currency, today],
  )

  if (!expenses || !categories || !currency) return <p className="loading">Loading…</p>

  const data: AppData = {
    expenses,
    categories,
    today,
    currency,
    symbol: currencySymbol(currency),
    money: (minor) => formatMoney(minor, currency),
    defaultMethod:
      (localStorage.getItem('lastPayment') as PaymentMethod | null) ?? (currency === 'INR' ? 'upi' : 'card'),
  }

  async function loadSample() {
    await loadSampleData(today, data.currency)
    notify('Sample data added. Remove it any time in Settings.')
  }

  return <AppContext.Provider value={{ data, insights, notify, loadSample }}>{children}</AppContext.Provider>
}
