// Every read and write of expenses, categories and settings goes through here, so
// deleted rows stay hidden and every change is marked for syncing.

import { db, type AppDatabase } from '../db'
import type { Category, NewExpense, StoredCategory, StoredExpense } from '../types'
import { storedDefaults } from './categories'
import type { ImportPlan } from './csv-import'
import { newId, stamp } from './ids'
import { generateSample } from './sample'

export type ExpenseInput = Omit<NewExpense, 'createdAt' | 'sample'>

/** Where this device keeps the last AI summary. */
export const AI_SUMMARY_KEY = 'aiSummary'

/** The summary quotes the figures, so it goes when they do. Returns a way to bring it back. */
function forgetSummary(): () => void {
  try {
    const saved = globalThis.localStorage?.getItem(AI_SUMMARY_KEY)
    globalThis.localStorage?.removeItem(AI_SUMMARY_KEY)
    return () => {
      if (saved) globalThis.localStorage.setItem(AI_SUMMARY_KEY, saved)
    }
  } catch {
    return () => {} // storage is switched off in this browser
  }
}

/** Newest first: by date, then by when it was added. */
export async function readExpenses(database: AppDatabase = db): Promise<StoredExpense[]> {
  const all = await database.expenses.toArray()
  return all.filter((e) => !e.deleted).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
}

/** Budgets the demo filled in, by category id. */
export async function readDemoBudgets(database: AppDatabase = db): Promise<Record<string, number>> {
  const saved = await database.settings.get('sampleBudgets')
  return saved ? JSON.parse(saved.value) : {}
}

export async function readCategories(database: AppDatabase = db): Promise<StoredCategory[]> {
  const [categories, expenses] = await Promise.all([database.categories.toArray(), readExpenses(database)])
  // A category deleted on one device while another was still using it stays visible.
  const inUse = new Set(expenses.map((e) => e.categoryId))
  return categories
    .filter((c) => !c.deleted || inUse.has(c.id))
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
}

export async function addExpense(input: ExpenseInput): Promise<string> {
  const id = newId()
  await db.expenses.add({ ...input, id, createdAt: Date.now(), updatedAt: stamp(), dirty: 1, deleted: false })
  return id
}

export async function addExpenses(inputs: ExpenseInput[]): Promise<string[]> {
  const time = Date.now()
  const rows = inputs.map(
    (input, index): StoredExpense => ({
      ...input,
      id: newId(),
      createdAt: time + index,
      updatedAt: stamp(),
      dirty: 1,
      deleted: false,
    }),
  )
  await db.expenses.bulkAdd(rows)
  return rows.map((row) => row.id)
}

async function changeExpense(id: string, changes: Partial<StoredExpense>) {
  await db.transaction('rw', db.expenses, async () => {
    const current = await db.expenses.get(id)
    if (!current) return
    await db.expenses.put({ ...current, ...changes, updatedAt: stamp(current.updatedAt), dirty: current.sample ? 0 : 1 })
  })
}

export const updateExpense = (id: string, changes: Partial<ExpenseInput>) => changeExpense(id, changes)
export const deleteExpense = (id: string) => changeExpense(id, { deleted: true })
export const restoreExpense = (id: string) => changeExpense(id, { deleted: false })

export async function deleteExpenses(ids: string[]): Promise<void> {
  for (const id of ids) await deleteExpense(id)
}

/** Saves a checked import and returns a way to take it back out. */
export async function applyImport(plan: ImportPlan): Promise<() => Promise<void>> {
  return db.transaction('rw', db.expenses, db.categories, async () => {
    const created = new Map<string, string>()
    for (const name of plan.newCategories) created.set(name, await addCategory({ name, icon: '🏷️' }))

    const ids = await addExpenses(
      plan.ready.map(({ date, amount, note, categoryId, newCategory, paymentMethod }) => ({
        date,
        amount,
        note,
        categoryId: categoryId ?? created.get(newCategory!)!,
        paymentMethod,
      })),
    )

    return async () => {
      await deleteExpenses(ids)
      for (const id of created.values()) await deleteCategory(id)
    }
  })
}

export async function addCategory(input: { name: string; icon: string }): Promise<string> {
  const id = newId()
  await db.categories.add({
    ...input,
    id,
    budget: 0,
    fixed: false,
    position: Date.now(),
    updatedAt: stamp(),
    dirty: 1,
    deleted: false,
  })
  return id
}

export async function updateCategory(id: string, changes: Partial<Omit<Category, 'id'>> & { deleted?: boolean }) {
  await db.transaction('rw', db.categories, db.settings, async () => {
    const current = await db.categories.get(id)
    if (!current) return
    await db.categories.put({ ...current, ...changes, updatedAt: stamp(current.updatedAt), dirty: 1 })

    // A budget the person sets is theirs, even when it equals the demo one.
    const demo = await readDemoBudgets()
    if (changes.budget === undefined || !(id in demo)) return
    delete demo[id]
    await db.settings.put({ key: 'sampleBudgets', value: JSON.stringify(demo) })
  })
}

export const deleteCategory = (id: string) => updateCategory(id, { deleted: true })
export const restoreCategory = (id: string) => updateCategory(id, { deleted: false })

export async function setCurrency(code: string): Promise<void> {
  const current = await db.settings.get('currency')
  await db.settings.put({ key: 'currency', value: code, updatedAt: stamp(current?.updatedAt), dirty: 1 })
}

export async function loadSampleData(today: string, currency: string): Promise<void> {
  await db.transaction('rw', db.expenses, db.categories, db.settings, async () => {
    if ((await db.expenses.filter((e) => e.sample === true).count()) > 0) return
    const categories = (await db.categories.toArray()).filter((c) => !c.deleted)
    const { expenses, budgets } = generateSample(today, categories, currency)
    await db.expenses.bulkAdd(
      expenses.map((e) => ({ ...e, id: newId(), updatedAt: 0, dirty: 0 as const, deleted: false })),
    )

    // Remember which budgets were filled in, so removing the demo can undo them.
    // These are not marked as changes, so demo budgets never reach the server.
    const applied: Record<string, number> = {}
    for (const category of categories) {
      const amount = budgets[category.id]
      if (amount && category.budget === 0) {
        await db.categories.update(category.id, { budget: amount })
        applied[category.id] = amount
      }
    }
    await db.settings.put({ key: 'sampleBudgets', value: JSON.stringify(applied) })
  })
}

export async function removeSampleData(): Promise<void> {
  forgetSummary()
  await db.transaction('rw', db.expenses, db.categories, db.settings, async () => {
    await db.expenses.filter((e) => e.sample === true).delete()
    for (const [id, amount] of Object.entries(await readDemoBudgets())) {
      const category = await db.categories.get(id)
      // Leave a budget alone if it was changed since.
      if (category?.budget !== amount) continue
      // If the category was edited meanwhile, the demo budget may have been synced, so sync its removal too.
      const synced = category.updatedAt > 0
      await db.categories.update(id, {
        budget: 0,
        ...(synced ? { updatedAt: stamp(category.updatedAt), dirty: 1 as const } : {}),
      })
    }
    await db.settings.delete('sampleBudgets')
  })
}

/** Deletes every expense and returns a way to bring them all back. */
export async function deleteAllExpenses(): Promise<() => Promise<void>> {
  const bringBackSummary = forgetSummary()
  return db.transaction('rw', db.expenses, db.categories, db.settings, async () => {
    // Copy what is about to go, so Undo brings back every row, budget and demo marker.
    const expenses = (await db.expenses.toArray()).filter((e) => !e.deleted)
    const demoMarker = await db.settings.get('sampleBudgets')
    const demo = await readDemoBudgets()
    const cleared = (await db.categories.toArray()).filter((c) => demo[c.id] === c.budget)

    await removeSampleData() // also clears the budgets the demo filled in
    for (const expense of expenses) if (!expense.sample) await deleteExpense(expense.id)

    return async () => {
      await db.transaction('rw', db.expenses, db.categories, db.settings, async () => {
        // A restore is a new change, so it must be newer than the deletion it undoes.
        for (const expense of expenses) {
          const now = await db.expenses.get(expense.id)
          await db.expenses.put(expense.sample ? expense : { ...expense, updatedAt: stamp(now?.updatedAt), dirty: 1 })
        }
        // Only the budgets cleared above come back. Anything else about a category may have changed since.
        for (const before of cleared) {
          const now = await db.categories.get(before.id)
          if (!now || now.budget !== 0) continue
          const synced = now.updatedAt !== before.updatedAt
          await db.categories.put({
            ...now,
            budget: before.budget,
            ...(synced ? { updatedAt: stamp(now.updatedAt), dirty: 1 as const } : {}),
          })
        }
        if (demoMarker) await db.settings.put(demoMarker)
      })
      bringBackSummary()
    }
  })
}

/** Forgets everything on this device, back to a fresh install. Used when switching accounts. */
export async function resetDevice(database: AppDatabase = db): Promise<void> {
  forgetSummary()
  await database.transaction('rw', database.expenses, database.categories, database.settings, async () => {
    await Promise.all([database.expenses.clear(), database.categories.clear(), database.settings.clear()])
    await database.categories.bulkAdd(storedDefaults())
  })
}
