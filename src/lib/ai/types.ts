// What the browser and the AI routes send each other.

export interface AiStatus {
  available: boolean
  /** Why not, in words for the person. */
  message?: string
}

export interface ReceiptRequest {
  /** A JPEG, base64 encoded. */
  image: string
  today: string
  currency: string
  categories: string[]
}

export interface ReceiptReading {
  /** In currency units, such as 249.5. */
  amount: number | null
  date: string | null
  merchant: string | null
  category: string | null
}

/** Amounts are in whole currency units. */
export interface SummaryRequest {
  month: string
  today: string
  currency: string
  spent: number
  lastMonthSameDays: number | null
  projectedForMonth: number | null
  categories: { name: string; spent: number; lastMonthSameDays: number | null; budget: number | null }[]
  largest: { date: string; category: string; amount: number; note: string }[]
  insights: { title: string; detail: string }[]
}
