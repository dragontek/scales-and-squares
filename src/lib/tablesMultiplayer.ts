import { Chess } from 'chess.js'
import { Query } from 'appwrite'
import {
  account,
  APPWRITE_DB_ID,
  ID,
  type LeaderboardCategory,
  type LeaderboardStatRow,
  type OnlineGameRow,
  type ProfileRow,
  type QueueRow,
  TABLES,
  tablesDB,
} from './appwrite'

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

const ALLOWED_AI_CATEGORIES = new Set<string>([
  'beginner',
  'casual',
  'intermediate',
  'advanced',
  'master',
  'reversi_easy',
  'reversi_medium',
  'reversi_hard',
  'connect4_easy',
  'connect4_medium',
  'connect4_hard',
  'checkers_easy',
  'checkers_medium',
  'checkers_hard',
])

interface SpectatorEntry {
  id: string
  name: string
}

function nowIso(): string {
  return new Date().toISOString()
}

function generateRoomCode(length = 6): string {
  let out = ''
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  }
  return out
}

function sanitizeName(raw: unknown, fallback = 'Guest'): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 32)
  return cleaned || fallback
}

function parseJsonList<T>(raw?: string): T[] {
  try {
    const parsed = JSON.parse(raw || '[]') as unknown
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

function computeElo(
  ratingA: number,
  ratingB: number,
  scoreA: number,
  kFactor = 32,
): [number, number] {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400))
  const expectedB = 1 - expectedA
  const scoreB = 1 - scoreA
  const nextA = Math.max(100, Math.round(ratingA + kFactor * (scoreA - expectedA)))
  const nextB = Math.max(100, Math.round(ratingB + kFactor * (scoreB - expectedB)))
  return [nextA, nextB]
}

async function requireUserId(): Promise<string> {
  try {
    const user = await account.get()
    return user.$id
  } catch {
    throw new Error('Authentication required. Please sign in first.')
  }
}

async function getOrCreateProfile(
  userId: string,
  requestedName?: unknown,
): Promise<ProfileRow> {
  try {
    const existing = await tablesDB.getRow<ProfileRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.PROFILES,
      rowId: userId,
    })
    const desired = sanitizeName(requestedName, '')
    if (desired && desired !== existing.displayName) {
      return await tablesDB.updateRow<ProfileRow>({
        databaseId: APPWRITE_DB_ID,
        tableId: TABLES.PROFILES,
        rowId: userId,
        data: { displayName: desired },
      })
    }
    return existing
  } catch {
    return await tablesDB.createRow<ProfileRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.PROFILES,
      rowId: userId,
      data: {
        displayName: sanitizeName(requestedName, `Player-${userId.slice(-4)}`),
        wins: 0,
        losses: 0,
        draws: 0,
        rating: 1200,
        gamesPlayed: 0,
      },
    })
  }
}

async function upsertCategoryStat(
  userId: string,
  displayName: string,
  category: LeaderboardCategory,
  outcome: 'win' | 'loss' | 'draw',
  nextRating?: number,
): Promise<LeaderboardStatRow> {
  const rowId = `${userId}_${category}`.slice(0, 36)
  let current: LeaderboardStatRow | null = null
  try {
    current = await tablesDB.getRow<LeaderboardStatRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.LEADERBOARD_STATS,
      rowId,
    })
  } catch {
    current = null
  }

  const wins = (current?.wins ?? 0) + (outcome === 'win' ? 1 : 0)
  const losses = (current?.losses ?? 0) + (outcome === 'loss' ? 1 : 0)
  const draws = (current?.draws ?? 0) + (outcome === 'draw' ? 1 : 0)
  const gamesPlayed = wins + losses + draws
  const winRate =
    gamesPlayed > 0 ? Math.round((wins / gamesPlayed) * 10000) / 10000 : 0
  const rating = nextRating ?? current?.rating ?? 1200

  return await tablesDB.upsertRow<LeaderboardStatRow>({
    databaseId: APPWRITE_DB_ID,
    tableId: TABLES.LEADERBOARD_STATS,
    rowId,
    data: {
      userId,
      displayName: sanitizeName(displayName, current?.displayName || 'Player'),
      category,
      wins,
      losses,
      draws,
      gamesPlayed,
      winRate,
      rating,
    },
  })
}

async function recordGameOutcome(
  game: OnlineGameRow,
  winner: 'white' | 'black' | 'draw',
): Promise<void> {
  const { whiteId, blackId } = game
  if (!whiteId || !blackId) return

  try {
    const [whiteProfile, blackProfile] = await Promise.all([
      getOrCreateProfile(whiteId, game.whiteName),
      getOrCreateProfile(blackId, game.blackName),
    ])

    const whiteScore = winner === 'white' ? 1 : winner === 'draw' ? 0.5 : 0
    const [nextWhiteRating, nextBlackRating] = game.isRated
      ? computeElo(
          whiteProfile.rating ?? 1200,
          blackProfile.rating ?? 1200,
          whiteScore,
        )
      : [whiteProfile.rating ?? 1200, blackProfile.rating ?? 1200]

    await Promise.all([
      tablesDB.updateRow<ProfileRow>({
        databaseId: APPWRITE_DB_ID,
        tableId: TABLES.PROFILES,
        rowId: whiteId,
        data: {
          wins: (whiteProfile.wins ?? 0) + (winner === 'white' ? 1 : 0),
          losses: (whiteProfile.losses ?? 0) + (winner === 'black' ? 1 : 0),
          draws: (whiteProfile.draws ?? 0) + (winner === 'draw' ? 1 : 0),
          gamesPlayed: (whiteProfile.gamesPlayed ?? 0) + 1,
          rating: nextWhiteRating,
        },
      }),
      tablesDB.updateRow<ProfileRow>({
        databaseId: APPWRITE_DB_ID,
        tableId: TABLES.PROFILES,
        rowId: blackId,
        data: {
          wins: (blackProfile.wins ?? 0) + (winner === 'black' ? 1 : 0),
          losses: (blackProfile.losses ?? 0) + (winner === 'white' ? 1 : 0),
          draws: (blackProfile.draws ?? 0) + (winner === 'draw' ? 1 : 0),
          gamesPlayed: (blackProfile.gamesPlayed ?? 0) + 1,
          rating: nextBlackRating,
        },
      }),
      upsertCategoryStat(
        whiteId,
        whiteProfile.displayName || 'White',
        'pvp',
        winner === 'white' ? 'win' : winner === 'black' ? 'loss' : 'draw',
        nextWhiteRating,
      ),
      upsertCategoryStat(
        blackId,
        blackProfile.displayName || 'Black',
        'pvp',
        winner === 'black' ? 'win' : winner === 'white' ? 'loss' : 'draw',
        nextBlackRating,
      ),
    ])
  } catch {
    // Do not block game completion if stat recording hits a transient error
  }
}

export async function handleDirectTablesAction<T>(
  payload: Record<string, unknown>,
): Promise<T> {
  const action = String(payload.action || '')
  const userId = await requireUserId()

  if (action === 'ensure-profile') {
    const profile = await getOrCreateProfile(userId, payload.displayName)
    return { profile } as T
  }

  if (action === 'create-room') {
    const profile = await getOrCreateProfile(userId, payload.displayName)
    const board = new Chess()
    let roomCode = generateRoomCode()

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const existing = await tablesDB.listRows<OnlineGameRow>({
        databaseId: APPWRITE_DB_ID,
        tableId: TABLES.GAMES,
        queries: [Query.equal('roomCode', roomCode), Query.limit(1)],
      })
      if (existing.total === 0) break
      roomCode = generateRoomCode()
    }

    const game = await tablesDB.createRow<OnlineGameRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.GAMES,
      rowId: ID.unique(),
      data: {
        roomCode,
        status: 'waiting',
        whiteId: userId,
        blackId: null,
        whiteName: profile.displayName || 'Player',
        blackName: null,
        fen: board.fen(),
        movesJson: '[]',
        spectatorsJson: '[]',
        turn: 'w',
        winner: 'none',
        endReason: 'none',
        isRated: Boolean(payload.isRated),
        lastMoveAt: nowIso(),
      },
    })
    return { game } as T
  }

  if (action === 'join-room') {
    const code = String(payload.roomCode || '')
      .trim()
      .toUpperCase()
    if (!code) {
      throw new Error('Room code is required.')
    }

    const found = await tablesDB.listRows<OnlineGameRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.GAMES,
      queries: [Query.equal('roomCode', code), Query.limit(1)],
    })
    const game = found.rows[0]
    if (!game) {
      throw new Error(`Room "${code}" not found.`)
    }

    if (game.whiteId === userId || game.blackId === userId) {
      const role = game.whiteId === userId ? 'white' : 'black'
      return { game, role } as T
    }

    const profile = await getOrCreateProfile(userId, payload.displayName)

    if (game.status === 'waiting' && !game.blackId) {
      const spectators = parseJsonList<SpectatorEntry>(game.spectatorsJson).filter(
        (s) => s.id !== userId,
      )
      const updated = await tablesDB.updateRow<OnlineGameRow>({
        databaseId: APPWRITE_DB_ID,
        tableId: TABLES.GAMES,
        rowId: game.$id,
        data: {
          blackId: userId,
          blackName: profile.displayName || 'Player',
          spectatorsJson: JSON.stringify(spectators),
          status: 'active',
          lastMoveAt: nowIso(),
        },
      })
      return { game: updated, role: 'black' } as T
    }

    const spectators = parseJsonList<SpectatorEntry>(game.spectatorsJson).filter(
      (s) => s.id !== userId,
    )
    spectators.push({
      id: userId,
      name: profile.displayName || 'Spectator',
    })
    const updated = await tablesDB.updateRow<OnlineGameRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.GAMES,
      rowId: game.$id,
      data: {
        spectatorsJson: JSON.stringify(spectators.slice(-30)),
      },
    })
    return { game: updated, role: 'spectator' } as T
  }

  if (action === 'challenge-winner') {
    const gameId = String(payload.gameId || '')
    if (!gameId) throw new Error('gameId is required.')

    const game = await tablesDB.getRow<OnlineGameRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.GAMES,
      rowId: gameId,
    })
    if (game.status !== 'completed') {
      throw new Error('You can challenge once the current game finishes.')
    }

    const profile = await getOrCreateProfile(userId, payload.displayName)
    const prevWhite = { id: game.whiteId, name: game.whiteName || 'White' }
    const prevBlack = {
      id: game.blackId || '',
      name: game.blackName || 'Black',
    }

    const champion =
      game.winner === 'black' && prevBlack.id ? prevBlack : prevWhite
    const runnerUp = champion.id === prevWhite.id ? prevBlack : prevWhite
    let spectators = parseJsonList<SpectatorEntry>(game.spectatorsJson)

    let nextWhite: { id: string; name: string }
    let nextBlack: { id: string; name: string }

    if (userId === champion.id) {
      if (!runnerUp.id) {
        throw new Error('No opponent available for rematch.')
      }
      nextWhite = runnerUp
      nextBlack = champion
    } else {
      nextWhite = champion
      nextBlack = {
        id: userId,
        name: profile.displayName || 'Challenger',
      }
      spectators = spectators.filter(
        (s) => s.id !== nextWhite.id && s.id !== nextBlack.id,
      )
      if (runnerUp.id && runnerUp.id !== userId) {
        spectators.push(runnerUp)
      }
    }

    const board = new Chess()
    const updated = await tablesDB.updateRow<OnlineGameRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.GAMES,
      rowId: gameId,
      data: {
        status: 'active',
        whiteId: nextWhite.id,
        whiteName: nextWhite.name,
        blackId: nextBlack.id,
        blackName: nextBlack.name,
        spectatorsJson: JSON.stringify(spectators.slice(-30)),
        fen: board.fen(),
        movesJson: '[]',
        turn: 'w',
        winner: 'none',
        endReason: 'none',
        lastMoveAt: nowIso(),
      },
    })
    return { game: updated } as T
  }

  if (action === 'queue-matchmake') {
    const profile = await getOrCreateProfile(userId, payload.displayName)
    const now = Date.now()
    const cutoff = new Date(now - 5 * 60 * 1000).toISOString()

    const candidates = await tablesDB.listRows<QueueRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.QUEUE,
      queries: [
        Query.equal('status', 'searching'),
        Query.greaterThan('queuedAt', cutoff),
        Query.limit(25),
      ],
    })

    const myRating = profile.rating ?? 1200
    const opponents = candidates.rows
      .filter((r) => r.userId !== userId)
      .sort(
        (a, b) =>
          Math.abs((a.rating ?? 1200) - myRating) -
          Math.abs((b.rating ?? 1200) - myRating),
      )

    let best: QueueRow | null = null
    for (const opp of opponents) {
      const queuedMs = Date.parse(opp.queuedAt || '')
      const waitSec = Number.isFinite(queuedMs) ? (now - queuedMs) / 1000 : 0
      const maxGap = waitSec > 15 ? 600 : 200
      if (Math.abs((opp.rating ?? 1200) - myRating) <= maxGap) {
        best = opp
        break
      }
    }

    if (best) {
      const board = new Chess()
      const callerIsWhite = Math.random() < 0.5
      const white = callerIsWhite
        ? { id: userId, name: profile.displayName || 'Player' }
        : { id: best.userId, name: best.displayName || 'Player' }
      const black = callerIsWhite
        ? { id: best.userId, name: best.displayName || 'Player' }
        : { id: userId, name: profile.displayName || 'Player' }

      const game = await tablesDB.createRow<OnlineGameRow>({
        databaseId: APPWRITE_DB_ID,
        tableId: TABLES.GAMES,
        rowId: ID.unique(),
        data: {
          roomCode: null,
          status: 'active',
          whiteId: white.id,
          blackId: black.id,
          whiteName: white.name,
          blackName: black.name,
          fen: board.fen(),
          movesJson: '[]',
          spectatorsJson: '[]',
          turn: 'w',
          winner: 'none',
          endReason: 'none',
          isRated: true,
          lastMoveAt: nowIso(),
        },
      })

      await tablesDB.updateRow<QueueRow>({
        databaseId: APPWRITE_DB_ID,
        tableId: TABLES.QUEUE,
        rowId: best.$id,
        data: { status: 'matched', gameId: game.$id },
      })

      try {
        await tablesDB.deleteRow({
          databaseId: APPWRITE_DB_ID,
          tableId: TABLES.QUEUE,
          rowId: userId,
        })
      } catch {
        // Queue row may not exist
      }

      return { matched: true, game } as T
    }

    const gamesPlayed = profile.gamesPlayed ?? 0
    const winRate = gamesPlayed > 0 ? (profile.wins ?? 0) / gamesPlayed : 0.5
    await tablesDB.upsertRow<QueueRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.QUEUE,
      rowId: userId,
      data: {
        userId,
        displayName: profile.displayName || 'Player',
        rating: myRating,
        winRate,
        status: 'searching',
        gameId: null,
        queuedAt: nowIso(),
      },
    })
    return { matched: false, queueId: userId } as T
  }

  if (action === 'cancel-matchmake') {
    try {
      await tablesDB.deleteRow({
        databaseId: APPWRITE_DB_ID,
        tableId: TABLES.QUEUE,
        rowId: userId,
      })
    } catch {
      // Ignore missing row
    }
    return { cancelled: true } as T
  }

  if (action === 'submit-move') {
    const gameId = String(payload.gameId || '')
    const from = String(payload.from || '')
    const to = String(payload.to || '')
    const promotion = String(payload.promotion || 'q')

    if (!gameId || !from || !to) {
      throw new Error('gameId, from, and to are required.')
    }

    const game = await tablesDB.getRow<OnlineGameRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.GAMES,
      rowId: gameId,
    })
    if (game.status !== 'active') {
      throw new Error('Game is not active.')
    }

    const expectedPlayer = game.turn === 'w' ? game.whiteId : game.blackId
    if (userId !== expectedPlayer) {
      throw new Error('It is not your turn.')
    }

    const board = new Chess()
    const previousMoves = parseJsonList<string>(game.movesJson)
    for (const san of previousMoves) {
      board.move(san)
    }

    let moveResult
    try {
      moveResult = board.move({ from, to, promotion })
    } catch {
      moveResult = null
    }
    if (!moveResult) {
      throw new Error('Illegal move.')
    }

    previousMoves.push(moveResult.san)

    let status: OnlineGameRow['status'] = 'active'
    let winner: OnlineGameRow['winner'] = 'none'
    let endReason = 'none'

    if (board.isCheckmate()) {
      status = 'completed'
      winner = board.turn() === 'b' ? 'white' : 'black'
      endReason = 'checkmate'
    } else if (board.isStalemate()) {
      status = 'completed'
      winner = 'draw'
      endReason = 'stalemate'
    } else if (board.isInsufficientMaterial()) {
      status = 'completed'
      winner = 'draw'
      endReason = 'insufficient_material'
    } else if (board.isThreefoldRepetition()) {
      status = 'completed'
      winner = 'draw'
      endReason = 'threefold_repetition'
    } else if (board.isDraw()) {
      status = 'completed'
      winner = 'draw'
      endReason = 'fifty_move_rule'
    }

    const updated = await tablesDB.updateRow<OnlineGameRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.GAMES,
      rowId: gameId,
      data: {
        fen: board.fen(),
        movesJson: JSON.stringify(previousMoves),
        turn: board.turn(),
        status,
        winner,
        endReason,
        lastMoveAt: nowIso(),
      },
    })

    if (status === 'completed' && winner !== 'none') {
      await recordGameOutcome(updated, winner)
    }
    return { game: updated } as T
  }

  if (action === 'resign-game') {
    const gameId = String(payload.gameId || '')
    if (!gameId) throw new Error('gameId is required.')

    const game = await tablesDB.getRow<OnlineGameRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.GAMES,
      rowId: gameId,
    })
    if (game.status !== 'active' && game.status !== 'waiting') {
      return { game } as T
    }
    if (userId !== game.whiteId && userId !== game.blackId) {
      throw new Error('Not a participant in this game.')
    }

    if (game.status === 'waiting') {
      const updated = await tablesDB.updateRow<OnlineGameRow>({
        databaseId: APPWRITE_DB_ID,
        tableId: TABLES.GAMES,
        rowId: gameId,
        data: {
          status: 'abandoned',
          winner: 'none',
          endReason: 'abandoned',
          lastMoveAt: nowIso(),
        },
      })
      return { game: updated } as T
    }

    const winner: 'white' | 'black' =
      game.whiteId === userId ? 'black' : 'white'
    const updated = await tablesDB.updateRow<OnlineGameRow>({
      databaseId: APPWRITE_DB_ID,
      tableId: TABLES.GAMES,
      rowId: gameId,
      data: {
        status: 'completed',
        winner,
        endReason: 'resign',
        lastMoveAt: nowIso(),
      },
    })
    await recordGameOutcome(updated, winner)
    return { game: updated } as T
  }

  if (action === 'record-ai-result') {
    const difficulty = String(payload.difficulty || '').toLowerCase()
    const outcome = String(payload.outcome || '').toLowerCase()
    if (!ALLOWED_AI_CATEGORIES.has(difficulty)) {
      throw new Error('Invalid difficulty category.')
    }
    if (outcome !== 'win' && outcome !== 'loss' && outcome !== 'draw') {
      throw new Error('Invalid outcome.')
    }

    const profile = await getOrCreateProfile(userId, payload.displayName)
    const stat = await upsertCategoryStat(
      userId,
      profile.displayName || 'Player',
      difficulty as LeaderboardCategory,
      outcome,
    )
    return { stat } as T
  }

  throw new Error(`Unsupported direct action: ${action}`)
}
