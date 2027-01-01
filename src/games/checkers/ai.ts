import {
  cloneCheckersBoard,
  getLegalCheckersMoves,
  type CheckersBoard,
  type CheckersColor,
  type CheckersMove,
} from './engine'

export type CheckersDifficulty = 'easy' | 'medium' | 'hard'

const DEPTH_BY_DIFFICULTY: Record<CheckersDifficulty, number> = {
  easy: 1,
  medium: 3,
  hard: 6,
}

function applyRaw(board: CheckersBoard, move: CheckersMove): CheckersBoard {
  const next = cloneCheckersBoard(board)
  const piece = next[move.from.row][move.from.col]!
  const promoted =
    piece.king ||
    (piece.color === 'R' && move.to.row === 0) ||
    (piece.color === 'B' && move.to.row === 7)

  next[move.from.row][move.from.col] = null
  for (const cap of move.captures) {
    next[cap.row][cap.col] = null
  }
  next[move.to.row][move.to.col] = { color: piece.color, king: promoted }
  return next
}

function evaluateBoard(board: CheckersBoard, ai: CheckersColor): number {
  let score = 0
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = board[r][c]
      if (!piece) continue
      const sign = piece.color === ai ? 1 : -1
      const base = piece.king ? 175 : 100
      const advance = piece.king
        ? 0
        : piece.color === 'B'
          ? r * 6
          : (7 - r) * 6
      const centerBonus = c >= 2 && c <= 5 ? 8 : 0
      const backRowDefense =
        !piece.king &&
        ((piece.color === 'B' && r === 0) || (piece.color === 'R' && r === 7))
          ? 12
          : 0
      score += sign * (base + advance + centerBonus + backRowDefense)
    }
  }
  return score
}

function minimax(
  board: CheckersBoard,
  depth: number,
  alpha: number,
  beta: number,
  turn: CheckersColor,
  ai: CheckersColor,
): number {
  const moves = getLegalCheckersMoves(board, turn)
  if (moves.length === 0) {
    return turn === ai ? -100000 - depth * 100 : 100000 + depth * 100
  }
  if (depth === 0) {
    return evaluateBoard(board, ai)
  }

  const nextTurn: CheckersColor = turn === 'R' ? 'B' : 'R'
  moves.sort((a, b) => b.captures.length - a.captures.length)

  if (turn === ai) {
    let best = -Infinity
    for (const move of moves) {
      const val = minimax(
        applyRaw(board, move),
        depth - 1,
        alpha,
        beta,
        nextTurn,
        ai,
      )
      if (val > best) best = val
      if (best > alpha) alpha = best
      if (beta <= alpha) break
    }
    return best
  }

  let best = Infinity
  for (const move of moves) {
    const val = minimax(
      applyRaw(board, move),
      depth - 1,
      alpha,
      beta,
      nextTurn,
      ai,
    )
    if (val < best) best = val
    if (best < beta) beta = best
    if (beta <= alpha) break
  }
  return best
}

export function chooseCheckersMove(
  board: CheckersBoard,
  ai: CheckersColor,
  difficulty: CheckersDifficulty,
): CheckersMove | null {
  const moves = getLegalCheckersMoves(board, ai)
  if (moves.length === 0) return null
  if (moves.length === 1) return moves[0]

  if (difficulty === 'easy' && Math.random() < 0.45) {
    return moves[Math.floor(Math.random() * moves.length)]
  }

  const depth = DEPTH_BY_DIFFICULTY[difficulty]
  const nextTurn: CheckersColor = ai === 'R' ? 'B' : 'R'

  const scored = moves.map((move) => {
    const raw = minimax(
      applyRaw(board, move),
      depth - 1,
      -Infinity,
      Infinity,
      nextTurn,
      ai,
    )
    const jitter =
      difficulty === 'easy'
        ? (Math.random() - 0.5) * 90
        : difficulty === 'medium'
          ? (Math.random() - 0.5) * 20
          : 0
    return { move, score: raw + jitter }
  })

  scored.sort((a, b) => b.score - a.score)
  return scored[0].move
}
