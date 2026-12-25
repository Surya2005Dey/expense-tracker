'use client'

import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'
import { attempt, authClient, problemFrom } from '../../lib/auth/client'
import { AuthCard, DeviceExpenses, EmailCode, PasswordField, Problem, useLeaveWhenSignedIn } from './parts'

export function SignUpForm() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [deleted, setDeleted] = useState(false)
  const [confirming, setConfirming] = useState(false)
  useLeaveWhenSignedIn()

  useEffect(() => {
    setDeleted(new URLSearchParams(window.location.search).has('deleted'))
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    const { data, error } = await attempt(authClient.signUp.email({ name: name.trim(), email: email.trim(), password }))
    if (error) setProblem(problemFrom(error, 'Could not create the account.'))
    // With email confirmation on, there is no session until the code is entered.
    else if ((data as { token?: string | null } | null)?.token) return window.location.replace('/')
    else setConfirming(true)
    setBusy(false)
  }

  if (confirming) {
    return (
      <AuthCard title="Confirm your email">
        <EmailCode email={email.trim()} onBack={() => setConfirming(false)} />
      </AuthCard>
    )
  }

  return (
    <AuthCard title="Create your account" intro="Your expenses are saved to your account, on every device you sign in to.">
      {deleted && (
        <p className="muted" role="status">
          Your account and its expenses were deleted.
        </p>
      )}
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <label className="field">
          <span>Name</span>
          <input autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Email</span>
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <PasswordField
          label="Password (at least 8 characters)"
          autoComplete="new-password"
          minLength={8}
          value={password}
          onChange={setPassword}
        />
        <Problem>{problem}</Problem>
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Creating…' : 'Create account'}
        </button>
        <DeviceExpenses />
      </form>
      <p className="auth-links">
        <span>
          Already have an account? <Link href="/auth/sign-in">Sign in</Link>
        </span>
      </p>
    </AuthCard>
  )
}
