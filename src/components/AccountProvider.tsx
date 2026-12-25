'use client'

// Who is signed in, and keeping this device and the account in step: on start,
// after changes, when the connection or the tab comes back, and once a minute
// while the app is open.

import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { markRestored, rememberAccount, rememberedAccount, restoredFor, sessionEnded, type Account } from '../lib/account'
import { attempt, authClient, problemFrom } from '../lib/auth/client'
import { accountsConfigured } from '../lib/auth/config'
import { resetDevice } from '../lib/data'
import { claimDevice, countPending, DeviceChangedError, deviceOwner, syncOnce } from '../lib/sync/engine'
import { apiRemote, SignedOutError } from '../lib/sync/remote'

export interface AccountState {
  /** 'off' when this copy has no accounts, so everything stays on the device. */
  phase: 'off' | 'checking' | 'signed-out' | 'signed-in'
  account: Account | null
  /** The server has confirmed the session, not just what this device remembers. */
  confirmed: boolean
  /** The server cannot be reached, so the app works from this device's copy. */
  offline: boolean
  /** The account's data is being downloaded to this device for the first time. */
  restoring: boolean
  status: 'idle' | 'syncing' | 'synced' | 'error'
  error: string
  lastSynced: Date | null
  /** This device holds data that belongs to a different account. */
  conflict: boolean
  syncNow(): Promise<void>
  /** Replaces another account's data on this device with the signed-in account's. */
  replaceDeviceData(): Promise<void>
  /** Signs out and removes this device's data, unless `keepData` says it belongs to someone else. */
  signOut(options?: { accountDeleted?: boolean; keepData?: boolean }): Promise<void>
}

const AccountContext = createContext<AccountState>({
  phase: 'off',
  account: null,
  confirmed: false,
  offline: false,
  restoring: false,
  status: 'idle',
  error: '',
  lastSynced: null,
  conflict: false,
  syncNow: async () => {},
  replaceDeviceData: async () => {},
  signOut: async () => {},
})

export const useAccount = () => useContext(AccountContext)

export function AccountProvider({ children }: { children: ReactNode }) {
  // Fixed when the app is built, so the same component is used for its whole life.
  return accountsConfigured ? <WithAccounts>{children}</WithAccounts> : <>{children}</>
}

function WithAccounts({ children }: { children: ReactNode }) {
  const session = authClient.useSession()
  const user = session.data?.user
  const remembered = useLiveQuery(() => rememberedAccount(), [], undefined)
  const restored = useLiveQuery(() => restoredFor(), [], undefined)

  const [status, setStatus] = useState<AccountState['status']>('idle')
  const [error, setError] = useState('')
  const [lastSynced, setLastSynced] = useState<Date | null>(null)
  const [conflict, setConflict] = useState(false)
  // The account a sync has been tried for since the page opened.
  const [attempted, setAttempted] = useState<string | null>(null)
  const running = useRef<Promise<void> | null>(null)
  const again = useRef(false)
  const leaving = useRef(false)
  const refetch = useRef(session.refetch)
  refetch.current = session.refetch

  let phase: AccountState['phase'] = 'signed-out'
  let account: Account | null = null
  let offline = false
  if (user) {
    phase = 'signed-in'
    account = {
      id: user.id,
      email: user.email,
      name: user.name ?? '',
      createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : undefined,
    }
  } else if (remembered && (session.isPending || session.error)) {
    // Show this device's copy while checking, and when there is no connection.
    phase = 'signed-in'
    account = remembered
    offline = Boolean(session.error)
  } else if (session.isPending || remembered === undefined) {
    phase = 'checking'
  }

  useEffect(() => {
    if (user) {
      void rememberAccount({
        id: user.id,
        email: user.email,
        name: user.name ?? '',
        createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : undefined,
      })
    }
  }, [user?.id, user?.email, user?.name])

  const signedOut = !user && !session.isPending && !session.error
  useEffect(() => {
    if (signedOut) void sessionEnded()
  }, [signedOut])

  const userId = phase === 'signed-in' ? account?.id : undefined

  const syncNow = useCallback((): Promise<void> => {
    if (!userId || leaving.current) return Promise.resolve()
    // Only one sync at a time; a request made meanwhile runs right after, in the same promise.
    if (running.current) {
      again.current = true
      return running.current
    }
    const run = async () => {
      try {
        const owner = await deviceOwner()
        if (owner && owner !== userId) {
          setConflict(true)
          return
        }
        if (!owner) await claimDevice(userId)
        setConflict(false)
        setStatus('syncing')
        do {
          again.current = false
          await syncOnce(apiRemote(userId))
        } while (again.current && !leaving.current)
        await markRestored(userId)
        setStatus('synced')
        setError('')
        setLastSynced(new Date())
      } catch (problem) {
        if (problem instanceof DeviceChangedError) {
          setStatus('idle')
        } else if (problem instanceof SignedOutError) {
          setStatus('idle')
          await refetch.current()
        } else {
          setStatus('error')
          setError(
            navigator.onLine
              ? problemFrom(problem, 'Sync failed.')
              : 'You are offline. Changes will be saved to your account when you reconnect.',
          )
        }
      } finally {
        setAttempted(userId)
      }
    }
    return (running.current = run().finally(() => {
      running.current = null
    }))
  }, [userId])

  useEffect(() => {
    void syncNow()
  }, [syncNow])

  const pending = useLiveQuery(() => countPending(), [])
  useEffect(() => {
    if (!userId || !pending) return
    const timer = setTimeout(() => void syncNow(), 1500)
    return () => clearTimeout(timer)
  }, [pending, userId, syncNow])

  useEffect(() => {
    if (!userId) return
    const wake = () => {
      if (document.visibilityState === 'visible') void syncNow()
    }
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', wake)
    const timer = setInterval(wake, 60_000)
    return () => {
      window.removeEventListener('online', wake)
      document.removeEventListener('visibilitychange', wake)
      clearInterval(timer)
    }
  }, [userId, syncNow])

  async function replaceDeviceData() {
    if (!userId || !account) return
    await running.current
    await resetDevice()
    await rememberAccount(account)
    await claimDevice(userId)
    setConflict(false)
    setAttempted(null)
    await syncNow()
  }

  async function signOut({ accountDeleted = false, keepData = false } = {}) {
    leaving.current = true
    // A sync still running finishes first, so nothing is written after the device is cleared.
    await running.current
    const { error } = await attempt(authClient.signOut())
    // A deleted account has nothing left to sign out of; otherwise the session is still there.
    if (error && !accountDeleted) {
      leaving.current = false
      throw new Error(problemFrom(error, 'Could not sign out. Try again.'))
    }
    if (!keepData) await resetDevice()
    window.location.replace(accountDeleted ? '/auth/sign-up?deleted=1' : '/auth/sign-in')
  }

  return (
    <AccountContext.Provider
      value={{
        phase,
        account,
        confirmed: Boolean(user),
        offline,
        // Only until the first try has finished, so a failing sync never takes the screen away again.
        restoring:
          phase === 'signed-in' &&
          !offline &&
          !conflict &&
          restored !== undefined &&
          restored !== userId &&
          attempted !== userId,
        status,
        error,
        lastSynced,
        conflict,
        syncNow,
        replaceDeviceData,
        signOut,
      }}
    >
      {children}
    </AccountContext.Provider>
  )
}
