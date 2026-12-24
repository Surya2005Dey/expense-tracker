import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../db'
import { defaultSettings, planImport, readSheet } from './csv-import'
import {
  addExpense,
  applyImport,
  deleteAllExpenses,
  deleteCategory,
  deleteExpense,
  loadSampleData,
  readCategories,
  readExpenses,
  removeSampleData,
  resetDevice,
  restoreExpense,
  setCurrency,
  updateCategory,
  updateExpense,
} from './data'

beforeEach(() => resetDevice())

const lunch = { amount: 100_00, categoryId: 'food', date: '2026-12-20', note: 'Lunch', paymentMethod: 'upi' as const }
const budgets = async () => (await readCategories()).filter((c) => c.budget > 0).map((c) => c.id)

describe('expenses', () => {
  it('can be added, changed, deleted and brought back', async () => {
    const id = await addExpense(lunch)
    await updateExpense(id, { amount: 120_00 })
    expect(await readExpenses()).toMatchObject([{ id, amount: 120_00, dirty: 1 }])

    await deleteExpense(id)
    expect(await readExpenses()).toEqual([])
    expect(await db.expenses.count()).toBe(1) // kept, so other devices hear about it

    await restoreExpense(id)
    expect(await readExpenses()).toHaveLength(1)
  })

  it('marks every change as newer than the last', async () => {
    const id = await addExpense(lunch)
    const times: number[] = []
    for (const amount of [1, 2, 3]) {
      await updateExpense(id, { amount })
      times.push((await db.expenses.get(id))!.updatedAt)
    }
    expect(times[1]).toBeGreaterThan(times[0])
    expect(times[2]).toBeGreaterThan(times[1])
  })

  it('keeps a deleted category visible while expenses still use it', async () => {
    await addExpense(lunch)
    await deleteCategory('food')
    await deleteCategory('rent')
    const names = (await readCategories()).map((c) => c.id)
    expect(names).toContain('food')
    expect(names).not.toContain('rent')
  })
})

describe('sample data', () => {
  it('comes and goes without touching real expenses or budgets', async () => {
    await addExpense(lunch)
    await loadSampleData('2026-12-24', 'INR')
    expect((await readExpenses()).length).toBeGreaterThan(100)
    expect(await budgets()).not.toEqual([])

    await removeSampleData()
    expect(await readExpenses()).toHaveLength(1)
    expect(await budgets()).toEqual([])
  })

  it('is never marked for upload', async () => {
    await loadSampleData('2026-12-24', 'INR')
    expect(await db.expenses.where('dirty').equals(1).count()).toBe(0)
    expect(await db.categories.where('dirty').equals(1).count()).toBe(0)
  })
})

describe('deleting everything', () => {
  it('can be undone, budgets and demo rows included', async () => {
    await addExpense(lunch)
    await loadSampleData('2026-12-24', 'INR')
    const before = { expenses: (await readExpenses()).length, budgets: await budgets() }

    const undo = await deleteAllExpenses()
    expect(await readExpenses()).toEqual([])
    expect(await budgets()).toEqual([])

    await undo()
    expect(await readExpenses()).toHaveLength(before.expenses)
    expect(await budgets()).toEqual(before.budgets)
  })
})

describe('importing', () => {
  it('adds rows and new categories, and undo removes both', async () => {
    const sheet = readSheet('Date,Amount,Category,Note\n2026-12-01,250,Pets,Food for Bruno\n2026-12-02,90,Food,Tea\n')
    const settings = defaultSettings(sheet, '2026-12-24', 'INR', 'upi')
    const undo = await applyImport(planImport(sheet, settings, await readCategories(), []))

    const pets = (await readCategories()).find((c) => c.name === 'Pets')
    expect(pets).toBeDefined()
    expect((await readExpenses()).map((e) => e.categoryId)).toEqual(['food', pets!.id])

    await undo()
    expect(await readExpenses()).toEqual([])
    expect((await readCategories()).map((c) => c.name)).not.toContain('Pets')
  })
})

describe('currency', () => {
  it('is saved and marked for sync', async () => {
    await setCurrency('EUR')
    expect(await db.settings.get('currency')).toMatchObject({ value: 'EUR', dirty: 1 })
  })
})

describe('the order of the list', () => {
  it('is newest first within a day too', async () => {
    const row = (n: number) => ({ ...lunch, id: `${9 - n}`, note: `n${n}`, createdAt: n, updatedAt: 1, dirty: 1 as const, deleted: false })
    await db.expenses.bulkAdd([2, 0, 3, 1].map(row))
    expect((await readExpenses()).map((e) => e.note)).toEqual(['n3', 'n2', 'n1', 'n0'])
  })
})

describe('undoing "delete all"', () => {
  it('keeps category changes that arrived from another device meanwhile', async () => {
    await addExpense(lunch)
    const undo = await deleteAllExpenses()
    await updateCategory('food', { name: 'Eating out', budget: 500_00 })
    await undo()
    expect(await db.categories.get('food')).toMatchObject({ name: 'Eating out', budget: 500_00 })
    expect(await readExpenses()).toHaveLength(1)
  })
})

describe('the saved AI summary', () => {
  const store = new Map<string, string>()
  beforeEach(() => {
    store.clear()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['every expense is deleted', () => deleteAllExpenses()],
    ['demo data is removed', () => removeSampleData()],
    ['the device is handed to another account', () => resetDevice()],
  ])('goes when %s', async (_when, act) => {
    store.set('aiSummary', 'old figures')
    await act()
    expect(store.has('aiSummary')).toBe(false)
  })

  it('comes back when "delete all" is undone', async () => {
    store.set('aiSummary', 'old figures')
    const undo = await deleteAllExpenses()
    await undo()
    expect(store.get('aiSummary')).toBe('old figures')
  })
})
