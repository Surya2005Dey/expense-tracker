import type { Category, StoredCategory } from '../types'

// The ids are fixed words, so the same default category on two devices is one and the same.
const category = (id: string, name: string, icon: string, position: number, fixed = false): Category => ({
  id,
  name,
  icon,
  budget: 0,
  fixed,
  position,
})

export const DEFAULT_CATEGORIES: Category[] = [
  category('food', 'Food', '🍔', 1),
  category('groceries', 'Groceries', '🛒', 2),
  category('transport', 'Transport', '🚌', 3),
  category('shopping', 'Shopping', '🛍️', 4),
  category('rent', 'Rent', '🏠', 5, true),
  category('bills', 'Bills', '💡', 6, true),
  category('health', 'Health', '💊', 7),
  category('entertainment', 'Entertainment', '🎬', 8),
  category('education', 'Education', '📚', 9),
  category('other', 'Other', '📦', 10),
]

/** Untouched defaults: older than any change, and nothing to upload. */
export const storedDefaults = (): StoredCategory[] =>
  DEFAULT_CATEGORIES.map((c) => ({ ...c, updatedAt: 0, dirty: 0, deleted: false }))
