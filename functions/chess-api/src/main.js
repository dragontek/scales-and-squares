import { Client, ID, Query, TablesDB } from 'node-appwrite'
import { Chess } from 'chess.js'

const DB_ID = process.env.APPWRITE_DATABASE_ID || 'chess_db'
const PROFILES = 'profiles'
const GAMES = 'games'
const QUEUE = 'matchmaking_queue'
const LEADERBOARD_STATS = 'leaderboard_stats'

const ALLOWED_AI_CATEGORIES = new Set([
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

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function generateRoomCode(length = 6) {
  let out = ''
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  }
  return out
}

function sanitizeName(raw, fallback = 'Guest') {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 32)
  return cleaned || fallback
}

function computeElo(ratingA, ratingB, scoreA, kFactor = 32) {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400))
  const expectedB = 1 - expectedA
  const scoreB = 1 - scoreA
  return {
    nextA: Math.max(100, Math.round(ratingA + kFactor * (scoreA - expectedA))),
    nextB: Math.max(100, Math.round(ratingB + kFactor * (scoreB - expectedB))),
  }
}

function parseSpectators(raw) {
  try {
    const parsed = JSON.parse(raw || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

async function getOrCreateProfile(tablesDB, userId, requestedName) {
  try {
    const existing = await tablesDB.getRow({
      databaseId: DB_ID,
      tableId: PROFILES,
      rowId: userId,
    })
    if (requestedName && sanitizeName(requestedName) !== existing.displayName) {
      return await tablesDB.updateRow({
        databaseId: DB_ID,
        tableId: PROFILES,
        rowId: userId,
        data: {
          displayName: sanitizeName(requestedName, existing.displayName),
        },
      })
    }
    return existing
  } catch {
    return await tablesDB.createRow({
      databaseId: DB_ID,
      tableId: PROFILES,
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
  tablesDB,
  { userId, displayName, category, outcome, nextRating },
) {
  const rowId = `${userId}_${category}`.slice(0, 36)
  let current = null
  try {
    current = await tablesDB.getRow({
      databaseId: DB_ID,
      tableId: LEADERBOARD_STATS,
      rowId,
    })
  } catch {
    current = null
  }

  const wins = (current?.wins ?? 0) + (outcome === 'win' ? 1 : 0)
  const losses = (current?.losses ?? 0) + (outcome === 'loss' ? 1 : 0)
  const draws = (current?.draws ?? 0) + (outcome === 'draw' ? 1 : 0)
  const gamesPlayed = wins + losses + draws
  const winRate = gamesPlayed > 0 ? Number((wins / gamesPlayed).toFixed(4)) : 0
  const rating = nextRating ?? current?.rating ?? 1200

  return await tablesDB.upsertRow({
    databaseId: DB_ID,
    tableId: LEADERBOARD_STATS,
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

async function recordGameOutcome(tablesDB, game, winner) {
  if (!game.whiteId || !game.blackId) return
  if (winner !== 'white' && winner !== 'black' && winner !== 'draw') return

  const [whiteProfile, blackProfile] = await Promise.all([
    getOrCreateProfile(tablesDB, game.whiteId, game.whiteName),
    getOrCreateProfile(tablesDB, game.blackId, game.blackName),
  ])

  const whiteScore = winner === 'white' ? 1 : winner === 'draw' ? 0.5 : 0
  const { nextA: nextWhiteRating, nextB: nextBlackRating } = game.isRated
    ? computeElo(whiteProfile.rating, blackProfile.rating, whiteScore)
    : { nextA: whiteProfile.rating, nextB: blackProfile.rating }

  await Promise.all([
    tablesDB.updateRow({
      databaseId: DB_ID,
      tableId: PROFILES,
      rowId: game.whiteId,
      data: {
        wins: whiteProfile.wins + (winner === 'white' ? 1 : 0),
        losses: whiteProfile.losses + (winner === 'black' ? 1 : 0),
        draws: whiteProfile.draws + (winner === 'draw' ? 1 : 0),
        gamesPlayed: whiteProfile.gamesPlayed + 1,
        rating: nextWhiteRating,
      },
    }),
    tablesDB.updateRow({
      databaseId: DB_ID,
      tableId: PROFILES,
      rowId: game.blackId,
      data: {
        wins: blackProfile.wins + (winner === 'black' ? 1 : 0),
        losses: blackProfile.losses + (winner === 'white' ? 1 : 0),
        draws: blackProfile.draws + (winner === 'draw' ? 1 : 0),
        gamesPlayed: blackProfile.gamesPlayed + 1,
        rating: nextBlackRating,
      },
    }),
    upsertCategoryStat(tablesDB, {
      userId: game.whiteId,
      displayName: whiteProfile.displayName,
      category: 'pvp',
      outcome:
        winner === 'white' ? 'win' : winner === 'black' ? 'loss' : 'draw',
      nextRating: nextWhiteRating,
    }),
    upsertCategoryStat(tablesDB, {
      userId: game.blackId,
      displayName: blackProfile.displayName,
      category: 'pvp',
      outcome:
        winner === 'black' ? 'win' : winner === 'white' ? 'loss' : 'draw',
      nextRating: nextBlackRating,
    }),
  ])
}

export default async ({ req, res, error }) => {
  const userId = req.headers['x-appwrite-user-id']
  if (!userId) {
    return res.json({ error: 'Authentication required.' }, 401)
  }

  const endpoint =
    process.env.APPWRITE_FUNCTION_API_ENDPOINT || 'https://cloud.appwrite.io/v1'
  const projectId = process.env.APPWRITE_FUNCTION_PROJECT_ID
  const apiKey = req.headers['x-appwrite-key'] || process.env.APPWRITE_API_KEY

  const client = new Client()
    .setEndpoint(endpoint)
    .setProject(projectId)
    .setKey(apiKey)

  const tablesDB = new TablesDB(client)

  let body = {}
  try {
    body =
      typeof req.body === 'string' && req.body
        ? JSON.parse(req.body)
        : req.body || {}
  } catch {
    return res.json({ error: 'Invalid JSON payload.' }, 400)
  }

  const action = body.action

  try {
    if (action === 'ensure-profile') {
      const profile = await getOrCreateProfile(
        tablesDB,
        userId,
        body.displayName,
      )
      return res.json({ profile })
    }

    if (action === 'create-room') {
      const profile = await getOrCreateProfile(
        tablesDB,
        userId,
        body.displayName,
      )
      const chess = new Chess()
      let roomCode = generateRoomCode()

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const existing = await tablesDB.listRows({
          databaseId: DB_ID,
          tableId: GAMES,
          queries: [Query.equal('roomCode', roomCode), Query.limit(1)],
        })
        if (existing.total === 0) break
        roomCode = generateRoomCode()
      }

      const game = await tablesDB.createRow({
        databaseId: DB_ID,
        tableId: GAMES,
        rowId: ID.unique(),
        data: {
          roomCode,
          status: 'waiting',
          whiteId: userId,
          blackId: null,
          whiteName: profile.displayName,
          blackName: null,
          fen: chess.fen(),
          movesJson: JSON.stringify([]),
          spectatorsJson: JSON.stringify([]),
          turn: 'w',
          winner: 'none',
          endReason: 'none',
          isRated: Boolean(body.isRated),
          lastMoveAt: new Date().toISOString(),
        },
      })

      return res.json({ game })
    }

    if (action === 'join-room') {
      const code = String(body.roomCode ?? '')
        .trim()
        .toUpperCase()
      if (!code) {
        return res.json({ error: 'Room code is required.' }, 400)
      }

      const found = await tablesDB.listRows({
        databaseId: DB_ID,
        tableId: GAMES,
        queries: [Query.equal('roomCode', code), Query.limit(1)],
      })
      if (found.total === 0) {
        return res.json({ error: `Room "${code}" not found.` }, 404)
      }

      const game = found.rows[0]
      if (game.whiteId === userId || game.blackId === userId) {
        return res.json({ game, role: game.whiteId === userId ? 'white' : 'black' })
      }

      const profile = await getOrCreateProfile(
        tablesDB,
        userId,
        body.displayName,
      )

      // Open seat -> join as Black and start the game
      if (game.status === 'waiting' && !game.blackId) {
        const spectators = parseSpectators(game.spectatorsJson).filter(
          (s) => s.id !== userId,
        )
        const updated = await tablesDB.updateRow({
          databaseId: DB_ID,
          tableId: GAMES,
          rowId: game.$id,
          data: {
            blackId: userId,
            blackName: profile.displayName,
            spectatorsJson: JSON.stringify(spectators),
            status: 'active',
            lastMoveAt: new Date().toISOString(),
          },
        })
        return res.json({ game: updated, role: 'black' })
      }

      // Room already has 2 players -> join as Spectator
      const spectators = parseSpectators(game.spectatorsJson)
      const existingIndex = spectators.findIndex((s) => s.id === userId)
      if (existingIndex >= 0) {
        spectators[existingIndex] = { id: userId, name: profile.displayName }
      } else {
        spectators.push({ id: userId, name: profile.displayName })
      }

      const updated = await tablesDB.updateRow({
        databaseId: DB_ID,
        tableId: GAMES,
        rowId: game.$id,
        data: {
          spectatorsJson: JSON.stringify(spectators.slice(-30)),
        },
      })

      return res.json({ game: updated, role: 'spectator' })
    }

    if (action === 'challenge-winner') {
      const { gameId } = body
      if (!gameId) {
        return res.json({ error: 'gameId is required.' }, 400)
      }

      const game = await tablesDB.getRow({
        databaseId: DB_ID,
        tableId: GAMES,
        rowId: gameId,
      })

      if (game.status !== 'completed') {
        return res.json(
          { error: 'You can challenge once the current game finishes.' },
          409,
        )
      }

      const profile = await getOrCreateProfile(
        tablesDB,
        userId,
        body.displayName,
      )

      // Keep the winner on the board as White; challenger plays Black.
      // On a draw (or if winner clicks rematch), rotate cleanly.
      const prevWhite = { id: game.whiteId, name: game.whiteName }
      const prevBlack = {
        id: game.blackId,
        name: game.blackName || 'Player',
      }

      const champion =
        game.winner === 'black' && prevBlack.id ? prevBlack : prevWhite
      const runnerUp = champion.id === prevWhite.id ? prevBlack : prevWhite

      let nextWhite
      let nextBlack
      let spectators = parseSpectators(game.spectatorsJson)

      if (userId === champion.id) {
        // Champion requested a rematch against the previous opponent
        if (!runnerUp.id) {
          return res.json({ error: 'No opponent available for rematch.' }, 400)
        }
        nextWhite = runnerUp
        nextBlack = champion
      } else {
        // Spectator or previous runner-up challenges the winner
        nextWhite = champion
        nextBlack = { id: userId, name: profile.displayName }

        // Remove new challenger from spectators; move displaced runner-up to spectators
        spectators = spectators.filter(
          (s) => s.id !== nextWhite.id && s.id !== nextBlack.id,
        )
        if (runnerUp.id && runnerUp.id !== userId) {
          spectators.push(runnerUp)
        }
      }

      const chess = new Chess()
      const updated = await tablesDB.updateRow({
        databaseId: DB_ID,
        tableId: GAMES,
        rowId: gameId,
        data: {
          status: 'active',
          whiteId: nextWhite.id,
          whiteName: nextWhite.name,
          blackId: nextBlack.id,
          blackName: nextBlack.name,
          spectatorsJson: JSON.stringify(spectators.slice(-30)),
          fen: chess.fen(),
          movesJson: JSON.stringify([]),
          turn: 'w',
          winner: 'none',
          endReason: 'none',
          lastMoveAt: new Date().toISOString(),
        },
      })

      return res.json({ game: updated })
    }

    if (action === 'queue-matchmake') {
      const profile = await getOrCreateProfile(
        tablesDB,
        userId,
        body.displayName,
      )
      const now = Date.now()
      const staleCutoff = new Date(now - 5 * 60 * 1000).toISOString()

      const candidates = await tablesDB.listRows({
        databaseId: DB_ID,
        tableId: QUEUE,
        queries: [
          Query.equal('status', 'searching'),
          Query.greaterThan('queuedAt', staleCutoff),
          Query.limit(25),
        ],
      })

      const opponents = candidates.rows
        .filter((row) => row.userId !== userId)
        .sort(
          (a, b) =>
            Math.abs(a.rating - profile.rating) -
            Math.abs(b.rating - profile.rating),
        )

      const best = opponents.find((opp) => {
        const waitMs = now - new Date(opp.queuedAt).getTime()
        const maxGap = waitMs > 15000 ? 600 : 200
        return Math.abs(opp.rating - profile.rating) <= maxGap
      })

      if (best) {
        const chess = new Chess()
        const callerIsWhite = Math.random() < 0.5
        const white = callerIsWhite
          ? { id: userId, name: profile.displayName }
          : { id: best.userId, name: best.displayName }
        const black = callerIsWhite
          ? { id: best.userId, name: best.displayName }
          : { id: userId, name: profile.displayName }

        const game = await tablesDB.createRow({
          databaseId: DB_ID,
          tableId: GAMES,
          rowId: ID.unique(),
          data: {
            roomCode: null,
            status: 'active',
            whiteId: white.id,
            blackId: black.id,
            whiteName: white.name,
            blackName: black.name,
            fen: chess.fen(),
            movesJson: JSON.stringify([]),
            turn: 'w',
            winner: 'none',
            endReason: 'none',
            isRated: true,
            lastMoveAt: new Date().toISOString(),
          },
        })

        // Notify waiting opponent via Realtime
        await tablesDB.updateRow({
          databaseId: DB_ID,
          tableId: QUEUE,
          rowId: best.$id,
          data: {
            status: 'matched',
            gameId: game.$id,
          },
        })

        // Clean up caller's queue entry if one existed
        try {
          await tablesDB.deleteRow({
            databaseId: DB_ID,
            tableId: QUEUE,
            rowId: userId,
          })
        } catch {
          // Ignore if not present
        }

        return res.json({ matched: true, game })
      }

      const winRate =
        profile.gamesPlayed > 0 ? profile.wins / profile.gamesPlayed : 0.5

      await tablesDB.upsertRow({
        databaseId: DB_ID,
        tableId: QUEUE,
        rowId: userId,
        data: {
          userId,
          displayName: profile.displayName,
          rating: profile.rating,
          winRate,
          status: 'searching',
          gameId: null,
          queuedAt: new Date(now).toISOString(),
        },
      })

      return res.json({ matched: false, queueId: userId })
    }

    if (action === 'cancel-matchmake') {
      try {
        await tablesDB.deleteRow({
          databaseId: DB_ID,
          tableId: QUEUE,
          rowId: userId,
        })
      } catch {
        // Already removed
      }
      return res.json({ cancelled: true })
    }

    if (action === 'submit-move') {
      const { gameId, from, to, promotion } = body
      if (!gameId || !from || !to) {
        return res.json({ error: 'gameId, from, and to are required.' }, 400)
      }

      const game = await tablesDB.getRow({
        databaseId: DB_ID,
        tableId: GAMES,
        rowId: gameId,
      })
      if (game.status !== 'active') {
        return res.json({ error: 'Game is not active.' }, 409)
      }

      const expectedPlayer = game.turn === 'w' ? game.whiteId : game.blackId
      if (userId !== expectedPlayer) {
        return res.json({ error: 'It is not your turn.' }, 403)
      }

      const chess = new Chess()
      const previousMoves = JSON.parse(game.movesJson || '[]')
      for (const san of previousMoves) {
        chess.move(san)
      }

      let applied
      try {
        applied = chess.move({ from, to, promotion: promotion || 'q' })
      } catch {
        return res.json({ error: 'Illegal move.' }, 400)
      }
      if (!applied) {
        return res.json({ error: 'Illegal move.' }, 400)
      }

      previousMoves.push(applied.san)

      let status = 'active'
      let winner = 'none'
      let endReason = 'none'

      if (chess.isCheckmate()) {
        status = 'completed'
        winner = chess.turn() === 'b' ? 'white' : 'black'
        endReason = 'checkmate'
      } else if (chess.isStalemate()) {
        status = 'completed'
        winner = 'draw'
        endReason = 'stalemate'
      } else if (chess.isInsufficientMaterial()) {
        status = 'completed'
        winner = 'draw'
        endReason = 'insufficient_material'
      } else if (chess.isThreefoldRepetition()) {
        status = 'completed'
        winner = 'draw'
        endReason = 'threefold_repetition'
      } else if (chess.isDrawByFiftyMoves()) {
        status = 'completed'
        winner = 'draw'
        endReason = 'fifty_move_rule'
      } else if (chess.isDraw()) {
        status = 'completed'
        winner = 'draw'
        endReason = 'draw'
      }

      const updated = await tablesDB.updateRow({
        databaseId: DB_ID,
        tableId: GAMES,
        rowId: gameId,
        data: {
          fen: chess.fen(),
          movesJson: JSON.stringify(previousMoves),
          turn: chess.turn(),
          status,
          winner,
          endReason,
          lastMoveAt: new Date().toISOString(),
        },
      })

      if (status === 'completed') {
        await recordGameOutcome(tablesDB, updated, winner)
      }

      return res.json({ game: updated })
    }

    if (action === 'resign-game') {
      const { gameId } = body
      if (!gameId) {
        return res.json({ error: 'gameId is required.' }, 400)
      }

      const game = await tablesDB.getRow({
        databaseId: DB_ID,
        tableId: GAMES,
        rowId: gameId,
      })
      if (game.status !== 'active' && game.status !== 'waiting') {
        return res.json({ game })
      }
      if (game.whiteId !== userId && game.blackId !== userId) {
        return res.json({ error: 'Not a participant in this game.' }, 403)
      }

      if (game.status === 'waiting') {
        const updated = await tablesDB.updateRow({
          databaseId: DB_ID,
          tableId: GAMES,
          rowId: gameId,
          data: {
            status: 'abandoned',
            winner: 'none',
            endReason: 'abandoned',
            lastMoveAt: new Date().toISOString(),
          },
        })
        return res.json({ game: updated })
      }

      const winner = game.whiteId === userId ? 'black' : 'white'
      const updated = await tablesDB.updateRow({
        databaseId: DB_ID,
        tableId: GAMES,
        rowId: gameId,
        data: {
          status: 'completed',
          winner,
          endReason: 'resign',
          lastMoveAt: new Date().toISOString(),
        },
      })

      await recordGameOutcome(tablesDB, updated, winner)
      return res.json({ game: updated })
    }

    if (action === 'record-ai-result') {
      const difficulty = String(body.difficulty ?? '').toLowerCase()
      const outcome = String(body.outcome ?? '').toLowerCase()
      if (!ALLOWED_AI_CATEGORIES.has(difficulty)) {
        return res.json({ error: 'Invalid difficulty category.' }, 400)
      }
      if (outcome !== 'win' && outcome !== 'loss' && outcome !== 'draw') {
        return res.json({ error: 'Invalid outcome.' }, 400)
      }

      const profile = await getOrCreateProfile(
        tablesDB,
        userId,
        body.displayName,
      )

      const stat = await upsertCategoryStat(tablesDB, {
        userId,
        displayName: profile.displayName,
        category: difficulty,
        outcome,
      })

      return res.json({ stat })
    }

    if (action === 'online-coach') {
      const prompt = String(body.prompt ?? '').trim()
      if (!prompt) {
        return res.json({ error: 'Prompt is required.' }, 400)
      }

      const coachApiUrl = process.env.COACH_API_URL
      const coachApiKey = process.env.COACH_API_KEY
      const coachModel = process.env.COACH_MODEL || 'gpt-4o-mini'

      if (!coachApiUrl || !coachApiKey) {
        return res.json(
          {
            error:
              'Online AI Coach is not configured on the Appwrite function yet (set COACH_API_URL and COACH_API_KEY in Function Settings).',
          },
          503,
        )
      }

      const response = await fetch(coachApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${coachApiKey}`,
        },
        body: JSON.stringify({
          model: coachModel,
          messages: [
            {
              role: 'system',
              content:
                'You are a sharp, warm British chess coach at an old English pub. Use ONLY the Stockfish verdict and board facts given—never invent captures, checks, or squares. Vary your phrasing every move. Reply with 1 concise plain-text sentence (under 24 words, no quotes, no markdown).',
            },
            { role: 'user', content: prompt },
          ],
          temperature: 0.65,
          max_tokens: 72,
        }),
      })

      if (!response.ok) {
        return res.json(
          { error: `Online coach upstream error (${response.status}).` },
          502,
        )
      }

      const data = await response.json()
      const text =
        data?.choices?.[0]?.message?.content?.trim()?.replace(/^["']|["']$/g, '') ||
        ''
      return res.json({ comment: text })
    }

    return res.json({ error: `Unknown action: ${String(action)}` }, 400)
  } catch (err) {
    error(err instanceof Error ? err.message : String(err))
    return res.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      500,
    )
  }
}
