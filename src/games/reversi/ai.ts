import {
  cloneBoard,
  countDiscs,
  getFlipsForMove,
  getValidMoves,
  opponentOf,
  type ReversiBoard,
  type ReversiDisc,
  type ReversiMove,
} from './engine'

export type ReversiDifficulty = 'easy' | 'medium' | 'hard'

const DEPTH_BY_DIFFICULTY: Record<ReversiDifficulty, number> = {
  easy: 1,
  medium: 2,
  hard: 5,
}

// Classic Reversi positional weights: strong corners, heavy penalty next to empty corners
const POSITION_WEIGHTS: readonly (readonly number[])[] = [
  [120, -25, 20, 5, 5, 20, -25, 120],
  [-25, -45, -5, -5, -5, -5, -45, -25],
  [20, -5, 15, 3, 3, 15, -5, 20],
  [5, -5, 3, 3, 3, 3, -5, 5],
  [5, -5, 3, 3, 3, 3, -5, 5],
  [20, -5, 15, 3, 3, 15, -5, 20],
  [-25, -45, -5, -5, -5, -5, -45, -25],
  [120, -25, 20, 5, 5, 20, -25, 120],
]

const CORNERS: readonly [number, number, [number, number][]][] = [
  [0, 0, [[0, 1], [1, 0], [1, 1]]],
  [0, 7, [[0, 6], [1, 7], [1, 6]]],
  [7, 0, [[6, 0], [7, 1], [6, 1]]],
  [7, 7, [[6, 7], [7, 6], [6, 6]]],
]

function applyRawMove(
  board: ReversiBoard,
  move: ReversiMove,
  player: ReversiDisc,
): ReversiBoard {
  const next = cloneBoard(board)
  const flips = getFlipsForMove(board, move.row, move.col, player)
  next[move.row][move.col] = player
  for (const flip of flips) {
    next[flip.row][flip.col] = player
  }
  return next
}

function evaluateBoard(board: ReversiBoard, aiPlayer: ReversiDisc): number {
  const opp = opponentOf(aiPlayer)
  const { black, white, empty } = countDiscs(board)
  const aiCount = aiPlayer === 'B' ? black : white
  const oppCount = aiPlayer === 'B' ? white : black

  // Endgame: exact disc differential dominates
  if (empty === 0) {
    return (aiCount - oppCount) * 1000
  }

  let score = 0
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = board[r][c]
      if (cell === aiPlayer) score += POSITION_WEIGHTS[r][c]
      else if (cell === opp) score -= POSITION_WEIGHTS[r][c]
    }
  }

  // Neutralize corner-adjacent penalties once that corner is occupied
  for (const [cr, cc, adj] of CORNERS) {
    const cornerOwner = board[cr][cc]
    if (!cornerOwner) continue
    for (const [ar, ac] of adj) {
      const cell = board[ar][ac]
      if (cell === aiPlayer) score -= POSITION_WEIGHTS[ar][ac]
      else if (cell === opp) score += POSITION_WEIGHTS[ar][ac]
    }
  }

  // Mobility bonus
  const aiMoves = getValidMoves(board, aiPlayer).length
  const oppMoves = getValidMoves(board, opp).length
  score += (aiMoves - oppMoves) * 12

  if (empty <= 12) {
    score += (aiCount - oppCount) * 18
  }

  return score
}

function minimax(
  board: ReversiBoard,
  depth: number,
  alpha: number,
  beta: number,
  currentPlayer: ReversiDisc,
  aiPlayer: ReversiDisc,
): number {
  const moves = getValidMoves(board, currentPlayer)
  const opp = opponentOf(currentPlayer)

  if (depth === 0) {
    return evaluateBoard(board, aiPlayer)
  }

  if (moves.length === 0) {
    const oppMoves = getValidMoves(board, opp)
    if (oppMoves.length === 0) {
      const { black, white } = countDiscs(board)
      const aiCount = aiPlayer === 'B' ? black : white
      const oppCount = aiPlayer === 'B' ? white : black
      return (aiCount - oppCount) * 1000
    }
    return minimax(board, depth - 1, alpha, beta, opp, aiPlayer)
  }

  // Order moves by positional weight for faster alpha-beta pruning
  moves.sort(
    (a, b) => POSITION_WEIGHTS[b.row][b.col] - POSITION_WEIGHTS[a.row][a.col],
  )

  const maximizing = currentPlayer === aiPlayer
  if (maximizing) {
    let best = -Infinity
    for (const move of moves) {
      const next = applyRawMove(board, move, currentPlayer)
      const val = minimax(next, depth - 1, alpha, beta, opp, aiPlayer)
      if (val > best) best = val
      if (best > alpha) alpha = best
      if (beta <= alpha) break
    }
    return best
  }

  let best = Infinity
  for (const move of moves) {
    const next = applyRawMove(board, move, currentPlayer)
    const val = minimax(next, depth - 1, alpha, beta, opp, aiPlayer)
    if (val < best) best = val
    if (best < beta) beta = best
    if (beta <= alpha) break
  }
  return best
}

export function chooseReversiMove(
  board: ReversiBoard,
  aiPlayer: ReversiDisc,
  difficulty: ReversiDifficulty,
): ReversiMove | null {
  const moves = getValidMoves(board, aiPlayer)
  if (moves.length === 0) return null
  if (moves.length === 1) return moves[0]

  if (difficulty === 'easy' && Math.random() < 0.45) {
    return moves[Math.floor(Math.random() * moves.length)]
  }

  const depth = DEPTH_BY_DIFFICULTY[difficulty]
  const opp = opponentOf(aiPlayer)

  const scored = moves.map((move) => {
    const next = applyRawMove(board, move, aiPlayer)
    const rawScore = minimax(
      next,
      depth - 1,
      -Infinity,
      Infinity,
      opp,
      aiPlayer,
    )
    const jitter =
      difficulty === 'easy'
        ? (Math.random() - 0.5) * 120
        : difficulty === 'medium'
          ? (Math.random() - 0.5) * 25
          : 0
    return { move, score: rawScore + jitter }
  })

  scored.sort((a, b) => b.score - a.score)
  return scored[0].move
}
