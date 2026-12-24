'use client'

// Sign in to keep phone and computer in step. Optional.

import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import { getSupabase, syncConfigured } from '../lib/supabase'
import { countPending } from '../lib/sync/engine'
import { useSync } from './SyncProvider'

export function SyncCard() {
  const sync = useSync()

  return (
    <section className="card">
      <h2>Sync across devices</h2>
      {!syncConfigured ? (
        <p className="muted">
          Off, so your data stays on this device. To keep a phone and a computer in step, connect a free Supabase
          project. The README shows how.
        </p>
      ) : !sync.email ? (
        <SignIn />
      ) : sync.conflict ? (
        <OtherAccountData />
      ) : (
        <>
          <p>
            Signed in as <strong>{sync.email}</strong>
          </p>
          <p className={sync.status === 'error' ? 'form-error' : 'muted'} role="status">
            {sync.status === 'syncing'
              ? 'Syncing…'
              : sync.status === 'error'
                ? sync.error
                : sync.lastSynced
                  ? `Up to date. Last synced at ${sync.lastSynced.toLocaleTimeString()}.`
                  : 'Waiting to sync…'}
          </p>
          <div className="button-row">
            <button type="button" disabled={sync.status === 'syncing'} onClick={() => void sync.syncNow()}>
              Sync now
            </button>
            <button type="button" onClick={() => void sync.signOut()}>
              Sign out
            </button>
          </div>
        </>
      )}
    </section>
  )
}

/** This device was synced with another account. Replacing its data takes a second click. */
function OtherAccountData() {
  const sync = useSync()
  const [confirming, setConfirming] = useState(false)
  const waiting = useLiveQuery(() => countPending()) ?? 0

  return (
    <>
      <p>
        Signed in as <strong>{sync.email}</strong>, but this device holds data synced with another account. What should
        happen to it?
      </p>
      {confirming && (
        <p className="form-error" role="alert">
          This removes everything on this device.{' '}
          {waiting > 0
            ? `${waiting} ${waiting === 1 ? 'change was' : 'changes were'} never uploaded to the other account and will be lost.`
            : 'What was already synced stays in the other account.'}
        </p>
      )}
      <div className="button-row">
        <button type="button" className="primary" onClick={() => void sync.resolveConflict('copy')}>
          Copy it into this account
        </button>
        <button
          type="button"
          className="danger"
          onClick={() => (confirming ? void sync.resolveConflict('replace') : setConfirming(true))}
        >
          {confirming ? 'Yes, replace it' : 'Replace it with this account’s data'}
        </button>
        <button type="button" onClick={() => void sync.signOut()}>
          Sign out
        </button>
      </div>
    </>
  )
}

function SignIn() {
  const [creating, setCreating] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const supabase = getSupabase()
    if (!supabase) return
    setBusy(true)
    setMessage('')
    const { data, error } = creating
      ? await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/settings` },
        })
      : await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) setMessage(error.message)
    else if (!data.session) setMessage('Check your email and click the link to confirm, then sign in here.')
  }

  return (
    <form className="sign-in" onSubmit={(event) => void submit(event)}>
      <p className="muted">
        Sign in with the same email on each device. Expenses already on this device are added to your account.
      </p>
      <label className="field">
        <span>Email</span>
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="field">
        <span>Password</span>
        <input
          type="password"
          autoComplete={creating ? 'new-password' : 'current-password'}
          required
          minLength={creating ? 8 : undefined}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {message && (
        <p className="muted" role="alert">
          {message}
        </p>
      )}
      <div className="button-row">
        <button type="submit" className="primary" disabled={busy}>
          {creating ? 'Create account' : 'Sign in'}
        </button>
        <button type="button" onClick={() => setCreating(!creating)}>
          {creating ? 'I have an account' : 'I need an account'}
        </button>
      </div>
    </form>
  )
}
