'use client'

import { useEffect } from 'react'

/** Turns on offline use in production builds (see public/sw.js). */
export function ServiceWorker() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    if (process.env.NODE_ENV === 'production') {
      void navigator.serviceWorker.register(`/sw.js?v=${process.env.NEXT_PUBLIC_BUILD_ID}`)
      return
    }
    // A worker left over from a production build would serve old files during development.
    void navigator.serviceWorker.getRegistrations().then((all) => all.forEach((r) => void r.unregister()))
    if ('caches' in window) void caches.keys().then((names) => names.forEach((name) => void caches.delete(name)))
  }, [])
  return null
}
