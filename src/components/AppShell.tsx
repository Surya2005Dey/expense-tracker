'use client'

// The header, navigation and undo message around every page, and the data they share.

import { useLiveQuery } from 'dexie-react-hooks'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { db } from '../db'
import { loadSampleData, readCategories, readExpenses } from '../lib/data'
import { toISODate } from '../lib/dates'
import { getInsights } from '../lib/insights'
import { currencySymbol, formatMoney, guessCurrency } from '../lib/money'
import type { AppData, Notify, PaymentMethod } from '../types'
import { AccountConflict } from './AccountConflict'
import { AccountProvider, useAccount } from './AccountProvider'
import { AppContext } from './AppContext'
import { Toast, type ToastState } from './Toast'

const TABS = [
  { href: '/', label: 'Dashboard' },
  { href: '/add', label: '+ Add' },
  { href: '/history', label: 'History' },
  { href: '/insights', label: 'Insights' },
  { href: '/settings', label: 'Settings' },
]

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <AccountProvider>
      <Frame>{children}</Frame>
    </AccountProvider>
  )
}

/** Signed out, only the sign-in pages show; signed in (or with no accounts), the app. */
function Frame({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { phase, account, conflict, restoring } = useAccount()
  const [toast, setToast] = useState<ToastState | null>(null)
  const closeToast = useCallback(() => setToast(null), [])
  const notify = useCallback<Notify>((message, undo) => setToast({ id: Date.now(), message, undo }), [])
  const signInPage = pathname.startsWith('/auth/')

  useEffect(() => {
    if (phase === 'signed-out' && !signInPage) router.replace('/auth/sign-in')
  }, [phase, signInPage, router])

  if (signInPage) {
    return (
      <div className="app auth-app">
        <header>
          <h1>Expense Tracker</h1>
        </header>
        <main>{children}</main>
      </div>
    )
  }
  if (phase === 'checking' || phase === 'signed-out') return <p className="loading">Loading…</p>

  return (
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
        {account && (
          <Link
            href="/account"
            className="account-link"
            aria-current={pathname === '/account' ? 'page' : undefined}
            title={account.email}
          >
            <span aria-hidden="true">{[...(account.name.trim() || account.email)][0]?.toUpperCase()}</span>
            <span className="visually-hidden">Account</span>
          </Link>
        )}
      </header>
      <main>
        {conflict ? (
          <AccountConflict />
        ) : restoring ? (
          <p className="loading">Getting your expenses…</p>
        ) : (
          <DataProvider notify={notify}>{children}</DataProvider>
        )}
      </main>
      <Toast toast={toast} onClose={closeToast} />
    </div>
  )
}

/** Today's date, kept up to date: the app is often left open past midnight. */
function useToday(): string {
  const [today, setToday] = useState(() => toISODate(new Date()))
  useEffect(() => {
    const check = () => setToday(toISODate(new Date()))
    const timer = setInterval(check, 30_000)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return today
}

/** Pages appear once the data has been read from the browser's database. */
function DataProvider({ notify, children }: { notify: Notify; children: ReactNode }) {
  const expenses = useLiveQuery(() => readExpenses())
  const categories = useLiveQuery(() => readCategories())
  const currency = useLiveQuery(async () => (await db.settings.get('currency'))?.value ?? guessCurrency())
  const today = useToday()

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
