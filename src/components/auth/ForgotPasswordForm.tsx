'use client'

// A code emailed to the address proves who is asking; then a new password is set.

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { attempt, authClient, problemFrom } from '../../lib/auth/client'
import { AuthCard, PasswordField, Problem, useLeaveWhenSignedIn } from './parts'

export function ForgotPasswordForm() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  useLeaveWhenSignedIn()

  async function sendCode(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    const { error } = await attempt(authClient.emailOtp.requestPasswordReset({ email: email.trim() }))
    if (error) setProblem(problemFrom(error, 'Could not send the code.'))
    else setSent(true)
    setBusy(false)
  }

  async function reset(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    const { error } = await attempt(authClient.emailOtp.resetPassword({ email: email.trim(), otp: code, password }))
    if (!error) return window.location.replace('/auth/sign-in?reset=1')
    setProblem(problemFrom(error, 'That code is wrong or has expired.'))
    setBusy(false)
  }

  return (
    <AuthCard title="Reset your password">
      {!sent ? (
        <form key="ask" className="auth-form" onSubmit={(event) => void sendCode(event)}>
          <p className="muted">We will email you a code to set a new password.</p>
          <label className="field">
            <span>Email</span>
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <Problem>{problem}</Problem>
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Sending…' : 'Email me a code'}
          </button>
        </form>
      ) : (
        <form key="reset" className="auth-form" onSubmit={(event) => void reset(event)}>
          <p>
            If <strong>{email.trim()}</strong> has an account, a 6-digit code is on its way. Check the spam folder too.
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
          <PasswordField
            label="New password (at least 8 characters)"
            autoComplete="new-password"
            minLength={8}
            value={password}
            onChange={setPassword}
          />
          <Problem>{problem}</Problem>
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Saving…' : 'Set new password'}
          </button>
          <div className="button-row">
            <button type="button" onClick={() => setSent(false)}>
              Send another code
            </button>
          </div>
        </form>
      )}
      <p className="auth-links">
        <Link href="/auth/sign-in">Back to sign in</Link>
      </p>
    </AuthCard>
  )
}
