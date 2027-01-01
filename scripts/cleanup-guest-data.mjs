import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { Client, Query, TablesDB, Users } = require('node-appwrite')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const config = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'appwrite.config.json'), 'utf8'),
)

const endpoint = process.env.APPWRITE_ENDPOINT || config.endpoint
const projectId = process.env.APPWRITE_PROJECT_ID || config.projectId
const apiKey = process.env.APPWRITE_API_KEY
const dryRun = String(process.env.DRY_RUN ?? 'true').toLowerCase() !== 'false'
const keepUserIdsEnv = (process.env.KEEP_USER_IDS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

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
const users = new Users(client)
const DB_ID = 'chess_db'

async function listAllRows(tableId) {
  const all = []
  let offset = 0
  const limit = 100
  while (true) {
    const res = await tablesDB.listRows({
      databaseId: DB_ID,
      tableId,
      queries: [Query.limit(limit), Query.offset(offset)],
    })
    const rows = res.rows || []
    all.push(...rows)
    if (rows.length < limit) break
    offset += limit
  }
  return all
}

async function listAllUsers() {
  const all = []
  let offset = 0
  const limit = 100
  while (true) {
    const res = await users.list({
      queries: [Query.limit(limit), Query.offset(offset)],
    })
    const batch = res.users || []
    all.push(...batch)
    if (batch.length < limit) break
    offset += limit
  }
  return all
}

console.log(`=== Guest Data Cleanup (${dryRun ? 'DRY RUN' : 'LIVE DELETE'}) ===`)

let realUserIds = new Set(keepUserIdsEnv)
let guestUserIds = new Set()
let canQueryUsers = false

try {
  const allUsers = await listAllUsers()
  canQueryUsers = true
  for (const u of allUsers) {
    if (u.email || u.phone) {
      realUserIds.add(u.$id)
      console.log(`  [KEEP ACCOUNT] ${u.$id} | name="${u.name || ''}" | email="${u.email || ''}"`)
    } else {
      guestUserIds.add(u.$id)
      console.log(`  [GUEST USER]   ${u.$id} | name="${u.name || ''}" | created=${u.$createdAt}`)
    }
  }
} catch (err) {
  console.warn(
    `Could not list Appwrite Auth users (${err?.message || err}). Falling back to KEEP_USER_IDS=${[...realUserIds].join(',') || '(none)'}.`,
  )
}

const profiles = await listAllRows('profiles')
const games = await listAllRows('games')
const queueRows = await listAllRows('matchmaking_queue')
const statRows = await listAllRows('leaderboard_stats')

console.log(
  `\nFound: ${profiles.length} profiles, ${games.length} games, ${queueRows.length} queue rows, ${statRows.length} leaderboard stats.`,
)

if (!canQueryUsers && realUserIds.size === 0) {
  console.log('\nProfiles in database:')
  for (const p of profiles) {
    console.log(
      `  profile ${p.$id} | displayName="${p.displayName}" | W-L-D=${p.wins}-${p.losses}-${p.draws} | created=${p.$createdAt}`,
    )
  }
  console.log('\nGames in database:')
  for (const g of games) {
    console.log(
      `  game ${g.$id} | code=${g.roomCode || '-'} | type=${g.gameType || 'chess'} | status=${g.status} | white=${g.whiteName}(${g.whiteId}) vs black=${g.blackName || '-'}(${g.blackId || '-'}) | created=${g.$createdAt}`,
    )
  }
  console.log(
    '\nNo users.read scope and no KEEP_USER_IDS provided — stopping safely without deleting anything.',
  )
  process.exit(0)
}

const isGuestId = (id) => {
  if (!id) return false
  if (realUserIds.has(id)) return false
  return canQueryUsers ? guestUserIds.has(id) || !realUserIds.has(id) : true
}

const gamesToDelete = games.filter(
  (g) => isGuestId(g.whiteId) && (!g.blackId || isGuestId(g.blackId)),
)
const profilesToDelete = profiles.filter((p) => isGuestId(p.$id))
const queueToDelete = queueRows.filter((q) => isGuestId(q.userId || q.$id))
const statsToDelete = statRows.filter((s) => isGuestId(s.userId))

console.log(`\nPlanned deletions:`)
console.log(`  Games: ${gamesToDelete.length} / ${games.length}`)
for (const g of gamesToDelete) {
  console.log(
    `    - game ${g.$id} | code=${g.roomCode || '-'} | type=${g.gameType || 'chess'} | status=${g.status} | white=${g.whiteName}(${g.whiteId}) vs black=${g.blackName || '-'}(${g.blackId || '-'})`,
  )
}
console.log(`  Profiles: ${profilesToDelete.length} / ${profiles.length}`)
for (const p of profilesToDelete) {
  console.log(`    - profile ${p.$id} | displayName="${p.displayName}"`)
}
console.log(`  Queue rows: ${queueToDelete.length} / ${queueRows.length}`)
console.log(`  Leaderboard stats: ${statsToDelete.length} / ${statRows.length}`)

if (dryRun) {
  console.log('\nDRY RUN complete — no rows were deleted.')
  process.exit(0)
}

for (const g of gamesToDelete) {
  await tablesDB.deleteRow({ databaseId: DB_ID, tableId: 'games', rowId: g.$id })
}
for (const p of profilesToDelete) {
  await tablesDB.deleteRow({ databaseId: DB_ID, tableId: 'profiles', rowId: p.$id })
}
for (const q of queueToDelete) {
  await tablesDB.deleteRow({
    databaseId: DB_ID,
    tableId: 'matchmaking_queue',
    rowId: q.$id,
  })
}
for (const s of statsToDelete) {
  await tablesDB.deleteRow({
    databaseId: DB_ID,
    tableId: 'leaderboard_stats',
    rowId: s.$id,
  })
}

console.log('\n✓ Cleanup complete!')
