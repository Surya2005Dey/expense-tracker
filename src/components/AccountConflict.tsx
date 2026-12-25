'use client'

// This device still holds another account's data, usually changes it never saved.
// They can only go back to that account: never into this one.

import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { countPending } from '../lib/sync/engine'
import { useAccount } from './AccountProvider'

export function AccountConflict() {
  const { account, replaceDeviceData, signOut } = useAccount()
  const [confirming, setConfirming] = useState(false)
  const [problem, setProblem] = useState('')
  const waiting = useLiveQuery(() => countPending()) ?? 0

  return (
    <section className="card">
      <h2>This device holds another account’s expenses</h2>
      <p>
        You are signed in as <strong>{account?.email}</strong>, but this device still has expenses from a different
        account
        {waiting > 0 && `, including ${waiting} ${waiting === 1 ? 'change' : 'changes'} it never saved`}.
      </p>
      <p className="muted">
        To keep them, sign out and sign in to that account. Or replace them with this account’s expenses.
      </p>
      {confirming && (
        <p className="form-error" role="alert">
          This removes the other account’s data from this device.
          {waiting > 0 && ' The changes it never saved will be lost.'}
        </p>
      )}
      {problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
      <div className="button-row">
        <button
          type="button"
          className="primary"
          onClick={() => signOut({ keepData: true }).catch((e: Error) => setProblem(e.message))}
        >
          Sign out
        </button>
        <button
          type="button"
          className="danger"
          onClick={() => (confirming ? void replaceDeviceData() : setConfirming(true))}
        >
          {confirming ? 'Yes, replace them' : 'Replace them'}
        </button>
      </div>
    </section>
  )
}
