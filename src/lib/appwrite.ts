import {
  Account,
  Channel,
  Client,
  ExecutionMethod,
  Functions,
  ID,
  OAuthProvider,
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
  LEADERBOARD_STATS: 'leaderboard_stats',
} as const

export type OnlineGameType = 'chess' | 'reversi' | 'connect4' | 'checkers'

export type LeaderboardCategory =
  | 'pvp'
  | 'beginner'
  | 'casual'
  | 'intermediate'
  | 'advanced'
  | 'master'
  | 'reversi_pvp'
  | 'reversi_easy'
  | 'reversi_medium'
  | 'reversi_hard'
  | 'connect4_pvp'
  | 'connect4_easy'
  | 'connect4_medium'
  | 'connect4_hard'
  | 'checkers_pvp'
  | 'checkers_easy'
  | 'checkers_medium'
  | 'checkers_hard'

export const isAppwriteConfigured = Boolean(endpoint && projectId)

export const appwriteClient = new Client()
if (endpoint && projectId) {
  appwriteClient.setEndpoint(endpoint).setProject(projectId)
}

export const account = new Account(appwriteClient)
export const tablesDB = new TablesDB(appwriteClient)
export const functions = new Functions(appwriteClient)
export const realtime = new Realtime(appwriteClient)
export { Channel, ID, OAuthProvider }

export interface ProfileRow extends Models.Row {
  displayName: string
  wins: number
  losses: number
  draws: number
  rating: number
  gamesPlayed: number
}

export interface LeaderboardStatRow extends Models.Row {
  userId: string
  displayName: string
  category: LeaderboardCategory
  wins: number
  losses: number
  draws: number
  gamesPlayed: number
  winRate: number
  rating: number
}

export interface OnlineGameRow extends Models.Row {
  roomCode: string | null
  gameType?: OnlineGameType | null
  status: 'waiting' | 'active' | 'completed' | 'abandoned'
  whiteId: string
  blackId: string | null
  whiteName: string
  blackName: string | null
  fen: string
  movesJson: string
  stateJson?: string | null
  spectatorsJson?: string
  turn: 'w' | 'b'
  winner: 'white' | 'black' | 'draw' | 'none'
  endReason: string
  isRated: boolean
  lastMoveAt: string
}

export interface QueueRow extends Models.Row {
  userId: string
  gameType?: OnlineGameType | null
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
      'Appwrite is not configured yet. Set VITE_APPWRITE_ENDPOINT and VITE_APPWRITE_PROJECT_ID to enable online mode.',
    )
  }

  // Handle TablesDB multiplayer & leaderboard actions directly from the browser
  // so self-hosted Appwrite instances never depend on function-to-API loopback.
  if (payload.action !== 'online-coach') {
    const { handleDirectTablesAction } = await import('./tablesMultiplayer')
    return await handleDirectTablesAction<T>(payload)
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

export async function fetchLeaderboardByCategory(
  category: LeaderboardCategory,
  sortBy: 'wins' | 'rating' = category === 'pvp' ? 'rating' : 'wins',
  limit = 25,
): Promise<LeaderboardStatRow[]> {
  if (!isAppwriteConfigured) return []

  const orderQueries =
    sortBy === 'rating'
      ? [Query.orderDesc('rating'), Query.orderDesc('wins')]
      : [Query.orderDesc('wins'), Query.orderDesc('winRate')]

  const response = await tablesDB.listRows<LeaderboardStatRow>({
    databaseId: APPWRITE_DB_ID,
    tableId: TABLES.LEADERBOARD_STATS,
    queries: [
      Query.equal('category', category),
      ...orderQueries,
      Query.limit(limit),
    ],
  })
  return response.rows
}

export async function recordAiGameResult(
  difficulty: Exclude<LeaderboardCategory, 'pvp'>,
  outcome: 'win' | 'loss' | 'draw',
  displayName?: string,
): Promise<LeaderboardStatRow | null> {
  if (!isAppwriteConfigured) return null
  const { stat } = await callChessApi<{ stat: LeaderboardStatRow }>({
    action: 'record-ai-result',
    difficulty,
    outcome,
    displayName,
  })
  return stat
}
