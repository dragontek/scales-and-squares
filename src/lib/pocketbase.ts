import PocketBase, { type RecordModel } from 'pocketbase'

const configuredUrl = (
  import.meta.env.VITE_POCKETBASE_URL as string | undefined
)?.trim()

// When embedded inside the PocketBase Go executable, default to same-origin.
export const POCKETBASE_URL =
  configuredUrl ||
  (typeof window !== 'undefined' ? window.location.origin : '')

// On GitHub Pages static demo (without VITE_POCKETBASE_URL), stay cleanly offline-only.
const isGitHubPagesWithoutBackend =
  !configuredUrl &&
  typeof window !== 'undefined' &&
  window.location.hostname.endsWith('.github.io')

export const isBackendConfigured = Boolean(
  POCKETBASE_URL && !isGitHubPagesWithoutBackend,
)

export const pb = new PocketBase(POCKETBASE_URL || undefined)
pb.autoCancellation(false)

export const COLLECTIONS = {
  USERS: 'users',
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

export interface UserProfileRecord extends RecordModel {
  email: string
  name: string
  wins: number
  losses: number
  draws: number
  rating: number
  gamesPlayed: number
}

export interface LeaderboardStatRow extends RecordModel {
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

export interface OnlineGameRow extends RecordModel {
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

export interface QueueRow extends RecordModel {
  userId: string
  gameType?: OnlineGameType | null
  displayName: string
  rating: number
  winRate: number
  status: 'searching' | 'matched'
  gameId: string | null
  queuedAt: string
}

export async function callGameApi<T>(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  if (!isBackendConfigured) {
    throw new Error('Online backend is not configured.')
  }
  return await pb.send<T>(`/api/ss/${action}`, {
    method: 'POST',
    body: payload,
  })
}

export async function fetchLeaderboardByCategory(
  category: LeaderboardCategory,
  sortBy: 'wins' | 'rating' =
    category === 'pvp' || category.endsWith('_pvp') ? 'rating' : 'wins',
  limit = 25,
): Promise<LeaderboardStatRow[]> {
  if (!isBackendConfigured) return []

  const sort = sortBy === 'rating' ? '-rating,-wins' : '-wins,-winRate'
  const result = await pb
    .collection(COLLECTIONS.LEADERBOARD_STATS)
    .getList<LeaderboardStatRow>(1, limit, {
      filter: pb.filter('category = {:cat}', { cat: category }),
      sort,
    })
  return result.items
}

export async function recordAiGameResult(
  difficulty: Exclude<
    LeaderboardCategory,
    'pvp' | 'reversi_pvp' | 'connect4_pvp' | 'checkers_pvp'
  >,
  outcome: 'win' | 'loss' | 'draw',
  displayName?: string,
): Promise<LeaderboardStatRow | null> {
  if (!isBackendConfigured) return null
  const { stat } = await callGameApi<{ stat: LeaderboardStatRow }>(
    'record-ai-result',
    {
      difficulty,
      outcome,
      displayName,
    },
  )
  return stat
}
