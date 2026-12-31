import { Client, ID, Query, TablesDB } from 'node-appwrite'
import { Chess } from 'chess.js'

const DB_ID = process.env.APPWRITE_DATABASE_ID || 'chess_db'
const PROFILES = 'profiles'
const GAMES = 'games'
const QUEUE = 'matchmaking_queue'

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
        return res.json({ game })
      }
      if (game.status !== 'waiting' || game.blackId) {
        return res.json({ error: 'This room is already full.' }, 409)
      }

      const profile = await getOrCreateProfile(
        tablesDB,
        userId,
        body.displayName,
      )

      const updated = await tablesDB.updateRow({
        databaseId: DB_ID,
        tableId: GAMES,
        rowId: game.$id,
        data: {
          blackId: userId,
          blackName: profile.displayName,
          status: 'active',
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

    return res.json({ error: `Unknown action: ${String(action)}` }, 400)
  } catch (err) {
    error(err instanceof Error ? err.message : String(err))
    return res.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      500,
    )
  }
}
