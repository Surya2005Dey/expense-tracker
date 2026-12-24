import { describe, expect, it } from 'vitest'
import type { Category, Expense } from '../types'
import { DEFAULT_CATEGORIES } from './categories'
import { findRecurring, getInsights, lastMonthToDate, monthSummary, total } from './insights'
import { generateSample } from './sample'

const FOOD = 'food'
const RENT = 'rent'
const SHOPPING = 'shopping'

/** Budgets are given in whole units. */
const categories = (budgets: Record<string, number> = {}): Category[] => [
  { id: FOOD, name: 'Food', icon: '', budget: (budgets[FOOD] ?? 0) * 100, fixed: false, position: 1 },
  { id: RENT, name: 'Rent', icon: '', budget: (budgets[RENT] ?? 0) * 100, fixed: true, position: 2 },
  { id: SHOPPING, name: 'Shopping', icon: '', budget: (budgets[SHOPPING] ?? 0) * 100, fixed: false, position: 3 },
]

let nextId = 0
const spend = (date: string, categoryId: string, units: number, note = ''): Expense => ({
  id: String(++nextId),
  date,
  categoryId,
  amount: units * 100,
  note,
  paymentMethod: 'cash',
  createdAt: 0,
})

/** One expense on each of the first `days` days of a month. */
const daily = (month: string, days: number, categoryId: string, units: number) =>
  Array.from({ length: days }, (_, i) => spend(`${month}-${String(i + 1).padStart(2, '0')}`, categoryId, units))

const money = (minor: number) => String(minor / 100)

const run = (expenses: Expense[], today: string, budgets?: Record<string, number>) =>
  getInsights({ expenses, categories: categories(budgets), today, money })

const ofKind = (kind: string, ...args: Parameters<typeof run>) => run(...args).filter((i) => i.kind === kind)

describe('comparing with last month', () => {
  it('counts only the same days of last month', () => {
    const expenses = [spend('2026-11-10', FOOD, 100), spend('2026-11-28', FOOD, 999)]
    expect(total(lastMonthToDate(expenses, '2026-12-24'))).toBe(100_00)
  })

  it('compares with all of last month on the last day of a shorter month', () => {
    const expenses = [spend('2027-01-31', FOOD, 50)]
    expect(total(lastMonthToDate(expenses, '2027-02-28'))).toBe(50_00)
  })

  it('reports a rise', () => {
    const expenses = [...daily('2026-11', 10, FOOD, 100), ...daily('2026-12', 10, FOOD, 150)]
    const titles = ofKind('comparison', expenses, '2026-12-10').map((i) => i.title)
    expect(titles).toHaveLength(2)
    expect(titles[0]).toMatch(/^Spending is up 50% on /)
    expect(titles[1]).toMatch(/^Food is up 50% on /)
  })

  it('stays quiet when last month was only partly recorded', () => {
    const expenses = [...daily('2026-11', 30, FOOD, 100).slice(20), ...daily('2026-12', 10, FOOD, 150)]
    expect(ofKind('comparison', expenses, '2026-12-10')).toEqual([])
    expect(monthSummary(expenses, categories(), '2026-12-10').previous).toBeNull()
  })
})

describe('month-end projection', () => {
  const projected = (expenses: Expense[], today: string) => monthSummary(expenses, categories(), today).projected

  it('waits for a week of data', () => {
    expect(projected(daily('2026-12', 5, FOOD, 100), '2026-12-05')).toBeNull()
  })

  it('averages flexible spending and counts fixed costs once', () => {
    const expenses = [spend('2026-12-01', RENT, 10_000), ...daily('2026-12', 10, FOOD, 100)]
    // 10,000 rent + 1,000 food so far + 21 more days at 100
    expect(projected(expenses, '2026-12-10')).toBe(13_100_00)
  })

  it('expects a fixed cost not yet paid to match last month', () => {
    const expenses = [spend('2026-11-28', RENT, 10_000), ...daily('2026-12', 10, FOOD, 100)]
    expect(projected(expenses, '2026-12-10')).toBe(13_100_00)
  })

  it('does not dilute the average for someone who started mid-month', () => {
    const expenses = daily('2026-12', 20, FOOD, 100).slice(10)
    // 1,000 over 10 recorded days, then 11 more days at 100
    expect(projected(expenses, '2026-12-20')).toBe(2_100_00)
  })
})

describe('budgets', () => {
  const tenDays = daily('2026-12', 10, FOOD, 100)

  it('flags a budget that is over', () => {
    expect(ofKind('budget', tenDays, '2026-12-10', { [FOOD]: 500 })[0]).toMatchObject({
      severity: 'critical',
      title: 'Food is over budget',
    })
  })

  it('says when a budget may run out', () => {
    expect(ofKind('budget', tenDays, '2026-12-10', { [FOOD]: 2000 })[0].title).toBe(
      'Food budget may run out around the 20th',
    )
  })

  it('does not warn about a fixed cost that used exactly its budget', () => {
    const expenses = [spend('2026-12-01', RENT, 10_000)]
    expect(ofKind('budget', expenses, '2026-12-10', { [RENT]: 10_000 })[0].title).toBe('All budgets are on track')
  })
})

describe('unusual expenses', () => {
  const history = [2, 6, 10, 14, 18].map((day) => spend(`2026-11-${String(day).padStart(2, '0')}`, SHOPPING, 100))
  const big = spend('2026-12-05', SHOPPING, 2000, 'Phone')

  it('flags a purchase far above the usual', () => {
    const [found] = ofKind('unusual', [...history, big], '2026-12-10')
    expect(found.title).toBe('Unusually large Shopping expense')
    expect(found.detail).toContain('20× your usual 100')
  })

  it('needs five earlier purchases to know what is usual', () => {
    expect(ofKind('unusual', [...history.slice(1), big], '2026-12-10')).toEqual([])
  })
})

describe('recurring payments', () => {
  it('finds the same amount a month apart', () => {
    const expenses = [spend('2026-11-03', FOOD, 649, 'Netflix'), spend('2026-12-03', FOOD, 649, 'netflix ')]
    expect(findRecurring(expenses, '2026-12-10')).toEqual([{ name: 'netflix', amount: 649_00 }])
  })

  it('needs three payments when the amount changes', () => {
    const two = [spend('2026-11-05', FOOD, 1000, 'Power'), spend('2026-12-05', FOOD, 1050, 'Power')]
    expect(findRecurring(two, '2026-12-10')).toEqual([])
    expect(findRecurring([spend('2026-10-05', FOOD, 980, 'Power'), ...two], '2026-12-10')).toHaveLength(1)
  })

  it('ignores weekly shopping', () => {
    const weekly = ['07', '14', '21', '28'].map((day) => spend(`2026-11-${day}`, FOOD, 500, 'Veg'))
    expect(findRecurring(weekly, '2026-12-01')).toEqual([])
  })

  it('drops a payment that has stopped', () => {
    const old = [spend('2026-08-01', FOOD, 999, 'Gym'), spend('2026-09-01', FOOD, 999, 'Gym')]
    expect(findRecurring(old, '2026-12-10')).toEqual([])
  })
})

describe('small purchases', () => {
  it('adds up many small buys in one category', () => {
    const expenses = [...daily('2026-12', 25, FOOD, 50), ...daily('2026-12', 5, SHOPPING, 500)]
    expect(ofKind('leak', expenses, '2026-12-25')[0].title).toBe('25 small Food purchases added up to 1250')
  })
})

describe('sample data', () => {
  const sample = (today: string) => {
    const { expenses, budgets } = generateSample(today, DEFAULT_CATEGORIES, 'INR')
    return {
      expenses: expenses.map((e, i) => ({ ...e, id: String(i) })),
      categories: DEFAULT_CATEGORIES.map((c) => ({ ...c, budget: budgets[c.id] ?? 0 })),
    }
  }

  it.each(['2026-12-24', '2027-01-15', '2027-03-08'])('shows every kind of insight on %s', (today) => {
    const found = getInsights({ ...sample(today), today, money })
    expect(new Set(found.map((i) => i.kind))).toEqual(
      new Set(['budget', 'comparison', 'unusual', 'recurring', 'leak']),
    )
    expect(sample(today).expenses.every((e) => e.date <= today)).toBe(true)
  })

  it('shows one budget over and one heading over', () => {
    const titles = getInsights({ ...sample('2026-12-24'), today: '2026-12-24', money }).map((i) => i.title)
    expect(titles).toContain('Shopping is over budget')
    expect(titles.some((t) => t.startsWith('Food budget may run out around the '))).toBe(true)
  })
})
