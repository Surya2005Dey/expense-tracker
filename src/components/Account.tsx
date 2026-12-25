'use client'

// The account page: who you are, whether everything is saved, your password,
// signing out and deleting the account.

import { useLiveQuery } from 'dexie-react-hooks'
import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import type { Account as Person } from '../lib/account'
import { attempt, authClient, problemFrom } from '../lib/auth/client'
import { countPending } from '../lib/sync/engine'
import { useAccount } from './AccountProvider'
import { PasswordField, Problem } from './auth/parts'

export function Account() {
  const { account } = useAccount()
  if (!account) {
    return (
      <section className="card">
        <h2>Account</h2>
        <p>Accounts are not set up on this copy, so your expenses stay on this device.</p>
      </section>
    )
  }
  return (
    <>
      <Profile key={account.id} account={account} />
      <Saving />
      <ChangePassword />
      <SigningOut />
      <DeleteAccount />
    </>
  )
}

function Profile({ account }: { account: Person }) {
  const [name, setName] = useState(account.name)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')

  async function save(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setNotice('')
    setProblem('')
    const { error } = await attempt(authClient.updateUser({ name: name.trim() }))
    if (error) setProblem(problemFrom(error, 'Could not save your name.'))
    else setNotice('Saved.')
    setBusy(false)
  }

  return (
    <section className="card">
      <h2>Your account</h2>
      <form className="auth-form" onSubmit={(event) => void save(event)}>
        <label className="field">
          <span>Name</span>
          <input autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="muted">
          {account.email}
          {account.createdAt &&
            ` · member since ${new Date(account.createdAt).toLocaleDateString(undefined, { dateStyle: 'long' })}`}
        </p>
        <Problem>{problem}</Problem>
        <div className="button-row">
          <button type="submit" disabled={busy || !name.trim() || name.trim() === account.name}>
            Save name
          </button>
          {notice && (
            <span className="muted" role="status">
              {notice}
            </span>
          )}
        </div>
      </form>
    </section>
  )
}

function Saving() {
  const { status, error, lastSynced, syncNow, offline } = useAccount()
  const waiting = useLiveQuery(() => countPending()) ?? 0

  const message =
    status === 'syncing'
      ? 'Saving…'
      : status === 'error'
        ? error
        : offline
          ? 'You are offline. Changes will be saved when you reconnect.'
          : waiting > 0
            ? `${waiting} ${waiting === 1 ? 'change is' : 'changes are'} waiting to be saved.`
            : lastSynced
              ? `Everything is saved to your account. Last checked at ${lastSynced.toLocaleTimeString()}.`
              : 'Checking your account…'

  return (
    <section className="card">
      <h2>Your expenses</h2>
      <p className={status === 'error' ? 'form-error' : 'muted'} role="status">
        {message}
      </p>
      <div className="button-row">
        <button type="button" disabled={status === 'syncing'} onClick={() => void syncNow()}>
          Sync now
        </button>
        <Link className="button-link" href="/settings">
          Export or import
        </Link>
      </div>
    </section>
  )
}

function ChangePassword() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')

  async function change(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setNotice('')
    setProblem('')
    const { error } = await attempt(
      authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true }),
    )
    if (error) setProblem(problemFrom(error, 'Could not change the password.'))
    else {
      setCurrent('')
      setNext('')
      setNotice('Password changed. Your other devices will be signed out within a minute.')
    }
    setBusy(false)
  }

  return (
    <section className="card">
      <h2>Password</h2>
      <form className="auth-form" onSubmit={(event) => void change(event)}>
        <PasswordField label="Current password" autoComplete="current-password" value={current} onChange={setCurrent} />
        <PasswordField
          label="New password (at least 8 characters)"
          autoComplete="new-password"
          minLength={8}
          value={next}
          onChange={setNext}
        />
        <Problem>{problem}</Problem>
        {notice && (
          <p className="muted" role="status">
            {notice}
          </p>
        )}
        <div className="button-row">
          <button type="submit" disabled={busy}>
            Change password
          </button>
        </div>
      </form>
    </section>
  )
}

function SigningOut() {
  const { syncNow, signOut } = useAccount()
  const [busy, setBusy] = useState(false)
  const [unsaved, setUnsaved] = useState(0)
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')

  async function leave() {
    setBusy(true)
    setProblem('')
    // Save what is waiting first, because signing out clears this device.
    await syncNow()
    const waiting = await countPending()
    if (waiting > 0 && !unsaved) {
      setUnsaved(waiting)
      setBusy(false)
      return
    }
    try {
      await signOut()
    } catch (error) {
      setProblem((error as Error).message)
      setBusy(false)
    }
  }

  async function signOutElsewhere() {
    setNotice('')
    setProblem('')
    const { error } = await attempt(authClient.revokeOtherSessions())
    if (error) setProblem(problemFrom(error, 'Could not sign out the other devices.'))
    else setNotice('Your other devices will be signed out within a minute.')
  }

  return (
    <section className="card">
      <h2>Sign out</h2>
      <p className="muted">Signing out removes your expenses from this device. They stay in your account.</p>
      {unsaved > 0 && (
        <p className="form-error" role="alert">
          {unsaved} {unsaved === 1 ? 'change has' : 'changes have'} not been saved to your account yet. Signing out now
          loses {unsaved === 1 ? 'it' : 'them'}.
        </p>
      )}
      <Problem>{problem}</Problem>
      {notice && (
        <p className="muted" role="status">
          {notice}
        </p>
      )}
      <div className="button-row">
        <button type="button" disabled={busy} onClick={() => void leave()}>
          {unsaved > 0 ? 'Sign out anyway' : 'Sign out'}
        </button>
        <button type="button" onClick={() => void signOutElsewhere()}>
          Sign out of other devices
        </button>
      </div>
    </section>
  )
}

function DeleteAccount() {
  const { signOut } = useAccount()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  async function remove(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      const response = await fetch('/api/account', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      const data = (await response.json().catch(() => null)) as { error?: string } | null
      if (response.ok) return await signOut({ accountDeleted: true })
      setProblem(data?.error ?? 'Could not delete the account. Try again.')
    } catch (error) {
      setProblem(problemFrom(error))
    }
    setBusy(false)
  }

  return (
    <section className="card">
      <h2>Delete account</h2>
      <p className="muted">
        Deletes your account and every expense saved in it. Other devices remove their copy the next time they connect.
        This cannot be undone, so export a copy first if you want to keep one.
      </p>
      {!open ? (
        <div className="button-row">
          <button type="button" className="danger" onClick={() => setOpen(true)}>
            Delete my account
          </button>
        </div>
      ) : (
        <form className="auth-form" onSubmit={(event) => void remove(event)}>
          <PasswordField label="Your password" autoComplete="current-password" value={password} onChange={setPassword} />
          <Problem>{problem}</Problem>
          <div className="button-row">
            <button type="submit" className="danger" disabled={busy}>
              {busy ? 'Deleting…' : 'Delete everything'}
            </button>
            <button type="button" onClick={() => setOpen(false)}>
              Keep my account
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
