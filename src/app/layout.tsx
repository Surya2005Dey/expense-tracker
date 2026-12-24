import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { AppShell } from '../components/AppShell'
import { ServiceWorker } from '../components/ServiceWorker'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Expense Tracker', template: '%s · Expense Tracker' },
  description: 'Track your spending and see where it goes. Works offline.',
  appleWebApp: { capable: true, title: 'Expenses' },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f9f9f9' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0b0b' },
  ],
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
        <ServiceWorker />
      </body>
    </html>
  )
}
