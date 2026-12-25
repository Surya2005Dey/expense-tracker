// What happens to a device's data when its session ends without "Sign out".

import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createDatabase } from '../db'
import { rememberAccount, rememberedAccount, sessionEnded } from './account'
import { claimDevice, deviceOwner } from './sync/engine'

let devices = 0
const device = () => createDatabase(`ended-${++devices}`)

const expense = (dirty: 0 | 1) => ({
  id: 'e1', amount: 100, categoryId: 'food', date: '2026-12-01', note: 'Lunch', paymentMethod: 'upi' as const,
  createdAt: 1, updatedAt: 1, dirty, deleted: false,
})

describe('a session that ends on its own', () => {
  it('takes the account’s saved data off the device', async () => {
    const database = device()
    await claimDevice('alice', database)
    await rememberAccount({ id: 'alice', email: 'a@example.com', name: 'A' }, database)
    await database.expenses.add(expense(0))

    await sessionEnded(database)

    expect(await database.expenses.count()).toBe(0)
    expect(await deviceOwner(database)).toBeUndefined()
    expect(await rememberedAccount(database)).toBeNull()
    expect(await database.categories.count()).toBe(10) // a fresh start, with the usual categories
  })

  it('keeps changes that never reached the account', async () => {
    const database = device()
    await claimDevice('alice', database)
    await database.expenses.add(expense(1))

    await sessionEnded(database)

    expect(await database.expenses.count()).toBe(1)
    expect(await deviceOwner(database)).toBe('alice')
  })

  it('leaves expenses added before there was any account', async () => {
    const database = device()
    await database.expenses.add(expense(0))

    await sessionEnded(database)

    expect(await database.expenses.count()).toBe(1)
  })
})
