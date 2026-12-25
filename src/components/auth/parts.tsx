'use client'

// Pieces shared by the sign-in pages and the account page.

import { useLiveQuery } from 'dexie-react-hooks'
import Link from 'next/link'
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { db } from '../../db'
import { attempt, authClient, problemFrom } from '../../lib/auth/client'
import { accountsConfigured } from '../../lib/auth/config'
import { deviceOwner } from '../../lib/sync/engine'
import { useAccount } from '../AccountProvider'

export function AuthCard({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section className="card auth-card">
      <h2>{title}</h2>
      {intro && <p className="muted">{intro}</p>}
      {accountsConfigured ? (
        children
      ) : (
        <p>
          Accounts are not set up on this copy, so your expenses stay on this device. <Link href="/">Back to the app</Link>
        </p>
      )}
    </section>
  )
}

/** Someone already signed in has no use for these pages. */
export function useLeaveWhenSignedIn() {
  const { confirmed } = useAccount()
  useEffect(() => {
    if (confirmed) window.location.replace('/')
  }, [confirmed])
}

/** Says when expenses added before there was an account will move into it. */
export function DeviceExpenses() {
  // Data that already belongs to an account is not offered to anyone else.
  const count =
    useLiveQuery(async () =>
      (await deviceOwner()) ? 0 : db.expenses.filter((e) => !e.deleted && !e.sample).count(),
    ) ?? 0
  if (count === 0) return null
  return (
    <p className="muted">
      {count === 1 ? 'The expense' : `The ${count} expenses`} already on this device will be added to your account.
    </p>
  )
}

export function PasswordField(props: {
  label: string
  value: string
  onChange(value: string): void
  autoComplete: 'current-password' | 'new-password'
  minLength?: number
}) {
  const id = useId()
  const [shown, setShown] = useState(false)
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      <div className="password-input">
        <input
          id={id}
          type={shown ? 'text' : 'password'}
          autoComplete={props.autoComplete}
          required
          minLength={props.minLength}
          maxLength={128}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
        <button type="button" aria-controls={id} aria-pressed={shown} onClick={() => setShown(!shown)}>
          {shown ? 'Hide' : 'Show'}
        </button>
      </div>
    </div>
  )
}

export function Problem({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <p className="form-error" role="alert">
      {children}
    </p>
  )
}

/** Entering the 6-digit code that Neon Auth emails to confirm an address. */
export function EmailCode({ email, onBack }: { email: string; onBack(): void }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [notice, setNotice] = useState('')
  const [wait, setWait] = useState(30)

  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  async function verify(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    const { error } = await attempt(authClient.emailOtp.verifyEmail({ email, otp: code.trim() }))
    if (!error) return window.location.replace('/')
    setProblem(problemFrom(error, 'That code is wrong or has expired.'))
    setBusy(false)
  }

  async function resend() {
    setWait(30)
    setProblem('')
    setNotice('')
    const { error } = await attempt(authClient.emailOtp.sendVerificationOtp({ email, type: 'email-verification' }))
    if (error) setProblem(problemFrom(error, 'Could not send a new code.'))
    else setNotice('A new code is on its way.')
  }

  return (
    <form className="auth-form" onSubmit={(event) => void verify(event)}>
      <p>
        We emailed a 6-digit code to <strong>{email}</strong>. Enter it within 5 minutes. Check the spam folder too.
      </p>
      <label className="field">
        <span>Code</span>
        <input
          className="code-input"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        />
      </label>
      <Problem>{problem}</Problem>
      {notice && (
        <p className="muted" role="status">
          {notice}
        </p>
      )}
      <button type="submit" className="primary" disabled={busy}>
        {busy ? 'Checking…' : 'Confirm email'}
      </button>
      <div className="button-row">
        <button type="button" disabled={wait > 0} onClick={() => void resend()}>
          {wait > 0 ? `Send a new code (${wait})` : 'Send a new code'}
        </button>
        <button type="button" onClick={onBack}>
          Use another email
        </button>
      </div>
      <p className="muted">
        No email? This address may already have an account. <Link href="/auth/forgot-password">Reset the password</Link>.
      </p>
    </form>
  )
}
