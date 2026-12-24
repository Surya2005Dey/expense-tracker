import type { Metadata } from 'next'
import { AddExpense } from '../../components/AddExpense'

export const metadata: Metadata = { title: 'Add' }

export default function Page() {
  return <AddExpense />
}
