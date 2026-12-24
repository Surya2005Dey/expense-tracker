'use client'

import { createContext, useContext } from 'react'
import type { Insight } from '../lib/insights'
import type { AppData, Notify } from '../types'

export interface App {
  data: AppData
  insights: Insight[]
  notify: Notify
  loadSample: () => Promise<void>
}

export const AppContext = createContext<App | null>(null)

export function useApp(): App {
  const app = useContext(AppContext)
  if (!app) throw new Error('useApp must be used inside AppShell')
  return app
}
