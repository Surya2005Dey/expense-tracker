'use client'

// Signing in, and deciding when to sync: on start, after changes, when the
// connection or the tab comes back, and once a minute while the app is open.

import type { Session } from '@supabase/supabase-js'
import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { resetDevice } from '../lib/data'
import { getSupabase } from '../lib/supabase'
import { claimDevice, countPending, deviceOwner, moveDeviceTo, syncOnce } from '../lib/sync/engine'
import { supabaseRemote } from '../lib/sync/remote'

interface Sync {
  email: string | null
  /** Proves who is signed in, for the AI routes. */
  token: string | undefined
  status: 'idle' | 'syncing' | 'synced' | 'error'
  error: string
  lastSynced: Date | null
  /** This device holds data that belongs to a different account. */
  conflict: boolean
  syncNow(): Promise<void>
  resolveConflict(choice: 'copy' | 'replace'): Promise<void>
  signOut(): Promise<void>
}

const SyncContext = createContext<Sync>({
  email: null,
  token: undefined,
  status: 'idle',
  error: '',
  lastSynced: null,
  conflict: false,
  syncNow: async () => {},
  resolveConflict: async () => {},
  signOut: async () => {},
})

export const useSync = () => useContext(SyncContext)

export function SyncProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<Sync['status']>('idle')
  const [error, setError] = useState('')
  const [lastSynced, setLastSynced] = useState<Date | null>(null)
  const [conflict, setConflict] = useState(false)
  const running = useRef(false)
  const again = useRef(false)

  const userId = session?.user.id

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  const syncNow = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !userId) return
    // Only one sync at a time; a request made meanwhile runs right after.
    if (running.current) {
      again.current = true
      return
    }
    running.current = true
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
        await syncOnce(supabaseRemote(supabase, userId))
      } while (again.current)
      setStatus('synced')
      setError('')
      setLastSynced(new Date())
    } catch (problem) {
      setStatus('error')
      setError(
        navigator.onLine
          ? problem instanceof Error
            ? problem.message
            : 'Sync failed.'
          : 'You are offline. Changes will upload when you reconnect.',
      )
    } finally {
      running.current = false
    }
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

  async function resolveConflict(choice: 'copy' | 'replace') {
    if (!userId) return
    if (choice === 'replace') {
      await resetDevice()
      await claimDevice(userId)
    } else {
      await moveDeviceTo(userId)
    }
    setConflict(false)
    await syncNow()
  }

  async function signOut() {
    await getSupabase()?.auth.signOut({ scope: 'local' })
    setStatus('idle')
    setError('')
    setConflict(false)
  }

  return (
    <SyncContext.Provider
      value={{
        email: session?.user.email ?? null,
        token: session?.access_token,
        status,
        error,
        lastSynced,
        conflict,
        syncNow,
        resolveConflict,
        signOut,
      }}
    >
      {children}
    </SyncContext.Provider>
  )
}
