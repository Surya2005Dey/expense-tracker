// Keeps the data on this device and on the server the same. Works offline: changes
// are marked "dirty" and uploaded later. When both sides changed a row, the newer
// change wins.

import { readDemoBudgets } from '../data'
import { db, type AppDatabase } from '../../db'
import type { StoredCategory } from '../../types'
import { DEFAULT_CATEGORIES } from '../categories'
import {
  CODECS,
  RejectedRowsError,
  SYNCED_SETTINGS,
  TABLES,
  type RemoteRow,
  type RemoteStore,
  type SyncTable,
} from './rows'

/** Re-read a little further back than needed, in case rows were saved out of order. */
const OVERLAP_MS = 2 * 60_000
const BATCH = 500

export interface SyncResult {
  pulled: number
  pushed: number
}

interface Row {
  updatedAt?: number
  dirty?: 0 | 1
  id?: string
  key?: string
  budget?: number
}

export async function syncOnce(remote: RemoteStore, database: AppDatabase = db): Promise<SyncResult> {
  const result = { pulled: 0, pushed: 0 }
  // Download first, so an older local change does not overwrite a newer one from elsewhere.
  for (const table of TABLES) result.pulled += await pullTable(remote, database, table)

  const refused: string[] = []
  for (const table of TABLES) result.pushed += await pushTable(remote, database, table, refused)
  if (refused.length > 0) {
    const changes = refused.length === 1 ? 'change' : 'changes'
    throw new Error(`${refused.length} ${changes} could not be uploaded: ${refused[0]}`)
  }
  return result
}

/** What gets sent for a local row. A budget the demo filled in never leaves the device. */
function outgoing(name: SyncTable, row: Row, demo: Record<string, number>): RemoteRow {
  const isDemo = name === 'categories' && demo[row.id!] === row.budget
  return CODECS[name].toRemote((isDemo ? { ...row, budget: 0 } : row) as never)
}

/**
 * A device that has never synced may have changed one thing about a default category, such as ticking
 * "Fixed cost". Only what it changed is laid over the account's copy, not the whole row.
 */
function mergeDefault(local: Row, server: Row): Row | null {
  const original = DEFAULT_CATEGORIES.find((c) => c.id === local.id)
  if (!original) return null
  const changed = (['name', 'icon', 'budget', 'fixed', 'position'] as const).filter(
    (field) => (local as StoredCategory)[field] !== original[field],
  )
  const mine = Object.fromEntries(changed.map((field) => [field, (local as StoredCategory)[field]]))
  return { ...server, ...mine, updatedAt: local.updatedAt, dirty: 1 }
}

async function pullTable(remote: RemoteStore, database: AppDatabase, name: SyncTable): Promise<number> {
  const codec = CODECS[name]
  const cursorKey = `cursor:${name}`
  const cursor = (await database.settings.get(cursorKey))?.value
  // Normally look a little further back than the newest row seen. Once a later look back finds nothing
  // new, start exactly from that row, so the same rows are not downloaded again and again.
  const movedAt = Number((await database.settings.get(`${cursorKey}:movedAt`))?.value ?? 0)
  const settled = (await database.settings.get(`${cursorKey}:settled`))?.value === cursor
  const askedAt = Date.now()
  const since = cursor && (settled ? cursor : new Date(Date.parse(cursor) - OVERLAP_MS).toISOString())
  const rows = await remote.pull(name, since ?? null)

  let applied = 0
  const table = database.table(name)
  await database.transaction('rw', table, database.settings, async () => {
    const demo = await readDemoBudgets(database)
    let latest = cursor ?? ''
    for (const row of rows) {
      const incoming = codec.fromRemote(row) as Row
      const id = incoming[codec.key]!
      const local: Row | undefined = await table.get(id)
      const localTime = local?.updatedAt ?? 0

      if (!local || incoming.updatedAt! > localTime) {
        await table.put(incoming)
        applied++
      } else if (incoming.updatedAt === localTime) {
        const same = JSON.stringify(outgoing(name, local, demo)) === JSON.stringify(codec.toRemote(incoming as never))
        if (same) {
          if (local.dirty) await table.update(id, { dirty: 0 }) // the server already has this change
        } else if (local.dirty) {
          // Two devices changed it in the same millisecond. Move this one on, so every device agrees.
          await table.update(id, { updatedAt: localTime + 1 })
        } else {
          await table.put(incoming)
          applied++
        }
      } else if (name === 'categories' && !cursor && local.dirty) {
        const merged = mergeDefault(local, incoming)
        if (merged) await table.put(merged)
      }

      const seen = row.server_updated_at
      if (seen && (!latest || Date.parse(seen) > Date.parse(latest))) latest = seen
    }

    if (latest && latest !== cursor) {
      await database.settings.bulkPut([
        { key: cursorKey, value: latest },
        { key: `${cursorKey}:movedAt`, value: String(askedAt) },
      ])
    } else if (cursor && askedAt - movedAt > OVERLAP_MS) {
      await database.settings.put({ key: `${cursorKey}:settled`, value: cursor })
    }
  })
  return applied
}

async function pushTable(
  remote: RemoteStore,
  database: AppDatabase,
  name: SyncTable,
  refused: string[],
): Promise<number> {
  const codec = CODECS[name]
  const table = database.table(name)
  const waiting = await pendingRows(database, name)
  const demo = await readDemoBudgets(database)
  let pushed = 0

  async function send(rows: typeof waiting) {
    await remote.push(
      name,
      rows.map((row) => outgoing(name, row, demo)),
    )
    await database.transaction('rw', table, async () => {
      for (const sent of rows) {
        const current = await table.get(sent[codec.key])
        // Changed again while uploading: leave it marked for the next round.
        if (current && current.updatedAt === sent.updatedAt) await table.update(sent[codec.key], { dirty: 0 })
      }
    })
    pushed += rows.length
  }

  for (let start = 0; start < waiting.length; start += BATCH) {
    const batch = waiting.slice(start, start + BATCH)
    try {
      await send(batch)
    } catch (error) {
      if (!(error instanceof RejectedRowsError)) throw error
      // One bad row refuses its whole batch, so send them one by one and keep the bad one back.
      for (const row of batch) {
        await send([row]).catch((problem: unknown) => {
          if (!(problem instanceof RejectedRowsError)) throw problem
          refused.push(problem.message)
        })
      }
    }
  }
  return pushed
}

async function pendingRows(database: AppDatabase, name: SyncTable) {
  const rows = await database.table(name).where('dirty').equals(1).toArray()
  // Demo rows and device-only settings never leave the device.
  if (name === 'expenses') return rows.filter((row) => !row.sample)
  if (name === 'settings') return rows.filter((row) => SYNCED_SETTINGS.includes(row.key))
  return rows
}

/** How many changes are waiting to be uploaded. */
export async function countPending(database: AppDatabase = db): Promise<number> {
  const counts = await Promise.all(TABLES.map(async (name) => (await pendingRows(database, name)).length))
  return counts.reduce((sum, count) => sum + count, 0)
}

/** The account this device's data is synced with, if any. */
export const deviceOwner = async (database: AppDatabase = db) => (await database.settings.get('syncUserId'))?.value

export async function claimDevice(userId: string, database: AppDatabase = db): Promise<void> {
  await database.settings.put({ key: 'syncUserId', value: userId })
}

/** Moves everything on this device into a different account: mark it all to be uploaded again. */
export async function moveDeviceTo(userId: string, database: AppDatabase = db): Promise<void> {
  await database.transaction('rw', database.expenses, database.categories, database.settings, async () => {
    await database.expenses.toCollection().modify((e) => {
      if (!e.sample) e.dirty = 1
    })
    // Untouched default categories have nothing to upload.
    await database.categories.toCollection().modify((c) => {
      if (c.updatedAt > 0) c.dirty = 1
    })
    await database.settings.toCollection().modify((s) => {
      if (SYNCED_SETTINGS.includes(s.key)) s.dirty = 1
    })
    await database.settings.where('key').startsWith('cursor:').delete()
    await claimDevice(userId, database)
  })
}
