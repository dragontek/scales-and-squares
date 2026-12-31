import {
  Account,
  Channel,
  Client,
  ExecutionMethod,
  Functions,
  Query,
  Realtime,
  TablesDB,
  type Models,
} from 'appwrite'

const endpoint = (
  import.meta.env.VITE_APPWRITE_ENDPOINT as string | undefined
)?.trim()
const projectId = (
  import.meta.env.VITE_APPWRITE_PROJECT_ID as string | undefined
)?.trim()

export const APPWRITE_DB_ID =
  (import.meta.env.VITE_APPWRITE_DATABASE_ID as string | undefined)?.trim() ||
  'chess_db'
export const APPWRITE_FUNCTION_ID =
  (import.meta.env.VITE_APPWRITE_FUNCTION_ID as string | undefined)?.trim() ||
  'chess-api'

export const TABLES = {
  PROFILES: 'profiles',
  GAMES: 'games',
  QUEUE: 'matchmaking_queue',
} as const

export const isAppwriteConfigured = Boolean(endpoint && projectId)

export const appwriteClient = new Client()
if (endpoint && projectId) {
  appwriteClient.setEndpoint(endpoint).setProject(projectId)
}

export const account = new Account(appwriteClient)
export const tablesDB = new TablesDB(appwriteClient)
export const functions = new Functions(appwriteClient)
export const realtime = new Realtime(appwriteClient)
export { Channel }

export interface ProfileRow extends Models.Row {
  displayName: string
  wins: number
  losses: number
  draws: number
  rating: number
  gamesPlayed: number
}

export interface OnlineGameRow extends Models.Row {
  roomCode: string | null
  status: 'waiting' | 'active' | 'completed' | 'abandoned'
  whiteId: string
  blackId: string | null
  whiteName: string
  blackName: string | null
  fen: string
  movesJson: string
  turn: 'w' | 'b'
  winner: 'white' | 'black' | 'draw' | 'none'
  endReason: string
  isRated: boolean
  lastMoveAt: string
}

export interface QueueRow extends Models.Row {
  userId: string
  displayName: string
  rating: number
  winRate: number
  status: 'searching' | 'matched'
  gameId: string | null
  queuedAt: string
}

export async function callChessApi<T>(
  payload: Record<string, unknown>,
): Promise<T> {
  if (!isAppwriteConfigured) {
    throw new Error(
      'Appwrite is not configured yet. Set VITE_APPWRITE_ENDPOINT and VITE_APPWRITE_PROJECT_ID to enable online multiplayer.',
    )
  }

  const execution = await functions.createExecution({
    functionId: APPWRITE_FUNCTION_ID,
    body: JSON.stringify(payload),
    async: false,
    xpath: '/',
    method: ExecutionMethod.POST,
    headers: { 'Content-Type': 'application/json' },
  })

  let parsed: (T & { error?: string }) | null = null
  try {
    parsed = execution.responseBody
      ? (JSON.parse(execution.responseBody) as T & { error?: string })
      : null
  } catch {
    parsed = null
  }

  if (execution.responseStatusCode >= 400 || execution.status === 'failed') {
    throw new Error(
      parsed?.error ||
        execution.errors ||
        `Server request failed (${execution.responseStatusCode}).`,
    )
  }

  if (!parsed) {
    throw new Error('Empty response from Chess API function.')
  }

  return parsed
}

export async function fetchLeaderboard(limit = 25): Promise<ProfileRow[]> {
  if (!isAppwriteConfigured) return []
  const response = await tablesDB.listRows<ProfileRow>({
    databaseId: APPWRITE_DB_ID,
    tableId: TABLES.PROFILES,
    queries: [
      Query.orderDesc('rating'),
      Query.orderDesc('wins'),
      Query.limit(limit),
    ],
  })
  return response.rows
}
