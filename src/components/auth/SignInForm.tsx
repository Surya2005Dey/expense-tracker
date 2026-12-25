'use client'

import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'
import { attempt, authClient, problemFrom } from '../../lib/auth/client'
import { AuthCard, DeviceExpenses, EmailCode, PasswordField, Problem, useLeaveWhenSignedIn } from './parts'

export function SignInForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [notice, setNotice] = useState('')
  const [confirming, setConfirming] = useState(false)
  useLeaveWhenSignedIn()

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('reset')) {
      setNotice('Your password was changed. Sign in with the new one.')
    }
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    setNotice('')
    const { error } = await attempt(authClient.signIn.email({ email: email.trim(), password }))
    if (!error) return window.location.replace('/')
    // The address still needs confirming; Neon Auth has emailed a code.
    if (error.code === 'EMAIL_NOT_VERIFIED') setConfirming(true)
    else setProblem(problemFrom(error, 'Could not sign in.'))
    setBusy(false)
  }

  if (confirming) {
    return (
      <AuthCard title="Confirm your email">
        <EmailCode
          email={email.trim()}
          onBack={() => {
            setConfirming(false)
            setBusy(false)
          }}
        />
      </AuthCard>
    )
  }

  return (
    <AuthCard title="Sign in" intro="Your expenses are saved to your account, on every device you sign in to.">
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        {notice && (
          <p className="muted" role="status">
            {notice}
          </p>
        )}
        <label className="field">
          <span>Email</span>
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <PasswordField label="Password" autoComplete="current-password" value={password} onChange={setPassword} />
        <Problem>{problem}</Problem>
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <DeviceExpenses />
      </form>
      <p className="auth-links">
        <Link href="/auth/forgot-password">Forgot your password?</Link>
        <span>
          New here? <Link href="/auth/sign-up">Create an account</Link>
        </span>
      </p>
    </AuthCard>
  )
}
