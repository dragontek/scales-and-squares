import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { Client, Functions, TablesDB } = require('node-appwrite')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const config = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'appwrite.config.json'), 'utf8'),
)

const endpoint = process.env.APPWRITE_ENDPOINT || config.endpoint
const projectId = process.env.APPWRITE_PROJECT_ID || config.projectId
const apiKey = process.env.APPWRITE_API_KEY

if (!endpoint || !projectId || !apiKey) {
  console.error(
    'Missing APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, or APPWRITE_API_KEY.',
  )
  process.exit(1)
}

const client = new Client()
  .setEndpoint(endpoint)
  .setProject(projectId)
  .setKey(apiKey)

const tablesDB = new TablesDB(client)
const functions = new Functions(client)

function isAlreadyExists(err) {
  return err?.code === 409 || String(err?.type || '').includes('already_exists')
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function ensureColumn(databaseId, tableId, col) {
  try {
    if (col.type === 'varchar') {
      await tablesDB.createVarcharColumn({
        databaseId,
        tableId,
        key: col.key,
        size: col.size,
        required: col.required,
      })
    } else if (col.type === 'text') {
      await tablesDB.createTextColumn({
        databaseId,
        tableId,
        key: col.key,
        required: col.required,
      })
    } else if (col.type === 'integer') {
      await tablesDB.createIntegerColumn({
        databaseId,
        tableId,
        key: col.key,
        required: col.required,
        min: col.min,
        max: col.max,
      })
    } else if (col.type === 'double' || col.type === 'float') {
      await tablesDB.createFloatColumn({
        databaseId,
        tableId,
        key: col.key,
        required: col.required,
        min: col.min,
        max: col.max,
      })
    } else if (col.type === 'boolean') {
      await tablesDB.createBooleanColumn({
        databaseId,
        tableId,
        key: col.key,
        required: col.required,
      })
    } else if (col.type === 'datetime') {
      await tablesDB.createDatetimeColumn({
        databaseId,
        tableId,
        key: col.key,
        required: col.required,
      })
    } else {
      throw new Error(`Unsupported column type: ${col.type}`)
    }
    console.log(`  + column ${tableId}.${col.key} (${col.type})`)
  } catch (err) {
    if (isAlreadyExists(err)) {
      console.log(`  = column ${tableId}.${col.key} already exists`)
      return
    }
    throw err
  }
}

async function waitForColumnsAvailable(databaseId, tableId) {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const res = await tablesDB.listColumns({ databaseId, tableId })
    const columns = res.columns || []
    const pending = columns.filter((c) => c.status !== 'available')
    if (pending.length === 0) return
    await sleep(1000)
  }
}

for (const db of config.tablesDB || []) {
  try {
    await tablesDB.create({ databaseId: db.$id, name: db.name, enabled: db.enabled })
    console.log(`+ database ${db.$id}`)
  } catch (err) {
    if (isAlreadyExists(err)) {
      console.log(`= database ${db.$id} already exists`)
    } else {
      throw err
    }
  }
}

for (const table of config.tables || []) {
  try {
    await tablesDB.createTable({
      databaseId: table.databaseId,
      tableId: table.$id,
      name: table.name,
      permissions: table.$permissions,
      rowSecurity: table.rowSecurity,
      enabled: table.enabled,
    })
    console.log(`+ table ${table.$id}`)
  } catch (err) {
    if (isAlreadyExists(err)) {
      await tablesDB.updateTable({
        databaseId: table.databaseId,
        tableId: table.$id,
        name: table.name,
        permissions: table.$permissions,
        rowSecurity: table.rowSecurity,
        enabled: table.enabled,
      })
      console.log(`= table ${table.$id} already exists (permissions synced)`)
    } else {
      throw err
    }
  }

  for (const col of table.columns || []) {
    await ensureColumn(table.databaseId, table.$id, col)
  }

  await waitForColumnsAvailable(table.databaseId, table.$id)

  for (const idx of table.indexes || []) {
    try {
      await tablesDB.createIndex({
        databaseId: table.databaseId,
        tableId: table.$id,
        key: idx.key,
        type: idx.type,
        columns: idx.columns,
        orders: idx.orders,
      })
      console.log(`  + index ${table.$id}.${idx.key}`)
    } catch (err) {
      if (isAlreadyExists(err)) {
        console.log(`  = index ${table.$id}.${idx.key} already exists`)
      } else {
        throw err
      }
    }
  }
}

console.log('✓ All TablesDB databases, tables, columns, and indexes synced.')

// Auto-detect the latest supported Node.js function runtime on this Appwrite instance
try {
  const res = await functions.listRuntimes()
  const runtimes = res.runtimes || []
  console.log(
    `Server runtimes: ${runtimes.map((r) => r.$id).join(', ') || '(none)'}`,
  )
  const nodeRuntimes = runtimes
    .filter((r) => String(r.$id || '').startsWith('node-'))
    .sort((a, b) =>
      b.$id.localeCompare(a.$id, undefined, { numeric: true }),
    )
  if (nodeRuntimes.length > 0) {
    const chosen = nodeRuntimes[0].$id
    console.log(`Selected Node runtime: ${chosen}`)
    if (Array.isArray(config.functions)) {
      for (const fn of config.functions) {
        if (String(fn.runtime || '').startsWith('node-')) {
          fn.runtime = chosen
        }
      }
      fs.writeFileSync(
        path.join(rootDir, 'appwrite.config.json'),
        `${JSON.stringify(config, null, 2)}\n`,
      )
    }
  }
} catch (err) {
  console.warn('Could not list function runtimes:', err?.message || err)
}
