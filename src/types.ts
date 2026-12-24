export type PaymentMethod = 'cash' | 'card' | 'upi' | 'bank'

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank', label: 'Bank' },
]

export interface Expense {
  id: string
  /** In hundredths of the currency unit (paise, cents). Always a positive whole number. */
  amount: number
  categoryId: string
  /** Local calendar date, YYYY-MM-DD. */
  date: string
  note: string
  paymentMethod: PaymentMethod
  createdAt: number
  /** Marks demo rows so they can be removed without touching real ones. They are never synced. */
  sample?: boolean
}

export type NewExpense = Omit<Expense, 'id'>

export interface Category {
  id: string
  name: string
  icon: string
  /** Monthly limit in hundredths. 0 means no budget. */
  budget: number
  /** Rent, bills and the like: counted once in forecasts instead of averaged per day. */
  fixed: boolean
  /** Order in lists. */
  position: number
}

/** Bookkeeping that lets two devices agree on what changed. */
export interface SyncFields {
  /** When it last changed, in ms. The newest change wins. */
  updatedAt: number
  /** 1 while this device has a change the server has not seen. A number, because booleans cannot be indexed. */
  dirty: 0 | 1
  /** Kept after deleting, so other devices learn about it. */
  deleted: boolean
}

export type StoredExpense = Expense & SyncFields
export type StoredCategory = Category & SyncFields

export interface Setting {
  key: string
  value: string
  updatedAt?: number
  dirty?: 0 | 1
}

/** What every screen is given. */
export interface AppData {
  /** Newest first. */
  expenses: Expense[]
  categories: Category[]
  today: string
  currency: string
  symbol: string
  money: (minor: number) => string
  defaultMethod: PaymentMethod
}

export type Notify = (message: string, undo?: () => Promise<unknown>) => void
