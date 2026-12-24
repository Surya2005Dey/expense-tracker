// Keeps the data on this device and on the server the same. Works offline: changes
// are marked "dirty" and uploaded later. When both sides changed a row, the newer
// change wins.

import { db, type AppDatabase } from '../../db'
import { CODECS, SYNCED_SETTINGS, TABLES, type RemoteStore, type SyncTable } from './rows'

/** Re-read a little further back than needed, in case rows were saved out of order. */
const OVERLAP_MS = 2 * 60_000
const BATCH = 500

export interface SyncResult {
  pulled: number
  pushed: number
}

export async function syncOnce(remote: RemoteStore, database: AppDatabase = db): Promise<SyncResult> {
  const result = { pulled: 0, pushed: 0 }
  // Download first, so an older local change does not overwrite a newer one from elsewhere.
  for (const table of TABLES) result.pulled += await pullTable(remote, database, table)
  for (const table of TABLES) result.pushed += await pushTable(remote, database, table)
  return result
}

async function pullTable(remote: RemoteStore, database: AppDatabase, name: SyncTable): Promise<number> {
  const codec = CODECS[name]
  const cursorKey = `cursor:${name}`
  const cursor = (await database.settings.get(cursorKey))?.value
  const rows = await remote.pull(name, cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : null)
  if (rows.length === 0) return 0

  let applied = 0
  const table = database.table(name)
  await database.transaction('rw', table, database.settings, async () => {
    let latest = cursor ?? ''
    for (const row of rows) {
      const incoming = codec.fromRemote(row) as { updatedAt: number; id?: string; key?: string }
      const id = incoming[codec.key]!
      const local = await table.get(id)
      if (!local || incoming.updatedAt > (local.updatedAt ?? 0)) {
        await table.put(incoming)
        applied++
      } else if (incoming.updatedAt === local.updatedAt && local.dirty) {
        await table.update(id, { dirty: 0 }) // the server already has this change
      }
      const seen = row.server_updated_at
      if (seen && (!latest || Date.parse(seen) > Date.parse(latest))) latest = seen
    }
    if (latest) await database.settings.put({ key: cursorKey, value: latest })
  })
  return applied
}

async function pushTable(remote: RemoteStore, database: AppDatabase, name: SyncTable): Promise<number> {
  const codec = CODECS[name]
  const table = database.table(name)
  const waiting = await pendingRows(database, name)

  for (let start = 0; start < waiting.length; start += BATCH) {
    const batch = waiting.slice(start, start + BATCH)
    await remote.push(
      name,
      batch.map((row) => codec.toRemote(row as never)),
    )
    await database.transaction('rw', table, async () => {
      for (const sent of batch) {
        const current = await table.get(sent[codec.key])
        // Changed again while uploading: leave it marked for the next round.
        if (current && current.updatedAt === sent.updatedAt) await table.update(sent[codec.key], { dirty: 0 })
      }
    })
  }
  return waiting.length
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
