import type { Metadata } from 'next'
import { History } from '../../components/History'

export const metadata: Metadata = { title: 'History' }

export default function Page() {
  return <History />
}
