// Creates or updates the app's tables in Neon: npm run db:migrate
// Uses DATABASE_URL from the environment, or else from .env.local.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { Client } from '@neondatabase/serverless'

if (!process.env.DATABASE_URL && existsSync('.env.local')) process.loadEnvFile('.env.local')
const url = process.env.DATABASE_URL
if (!url) {
  console.error('Set DATABASE_URL (see .env.example).')
  process.exit(1)
}

const folder = new URL('../db/migrations/', import.meta.url)
const client = new Client(url)
await client.connect()
try {
  // Each file is written to be safe to run again, so all of them run every time.
  for (const name of readdirSync(folder).filter((n) => n.endsWith('.sql')).sort()) {
    await client.query(readFileSync(new URL(name, folder), 'utf8'))
    console.log('applied', name)
  }
} finally {
  await client.end()
}
