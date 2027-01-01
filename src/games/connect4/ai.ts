import {
  C4_COLS,
  C4_ROWS,
  cloneC4Board,
  findWinningFour,
  getDropRow,
  getValidColumns,
  type C4Board,
  type C4Cell,
  type C4Disc,
} from './engine'

export type Connect4Difficulty = 'easy' | 'medium' | 'hard'

const DEPTH_BY_DIFFICULTY: Record<Connect4Difficulty, number> = {
  easy: 1,
  medium: 3,
  hard: 6,
}

// Center-out column order dramatically improves alpha-beta pruning speed
const CENTER_ORDER = [3, 2, 4, 1, 5, 0, 6]

function scoreWindow(window: C4Cell[], ai: C4Disc, opp: C4Disc): number {
  let aiCount = 0
  let oppCount = 0
  let emptyCount = 0

  for (const cell of window) {
    if (cell === ai) aiCount += 1
    else if (cell === opp) oppCount += 1
    else emptyCount += 1
  }

  if (aiCount === 4) return 10000
  if (aiCount === 3 && emptyCount === 1) return 12
  if (aiCount === 2 && emptyCount === 2) return 3
  if (oppCount === 3 && emptyCount === 1) return -16
  if (oppCount === 2 && emptyCount === 2) return -3
  return 0
}

function evaluateBoard(board: C4Board, ai: C4Disc): number {
  const opp: C4Disc = ai === 'R' ? 'Y' : 'R'
  let score = 0

  // Center column control bonus
  const centerCol = Math.floor(C4_COLS / 2)
  for (let r = 0; r < C4_ROWS; r += 1) {
    if (board[r][centerCol] === ai) score += 6
    else if (board[r][centerCol] === opp) score -= 4
  }

  // Horizontal windows
  for (let r = 0; r < C4_ROWS; r += 1) {
    for (let c = 0; c <= C4_COLS - 4; c += 1) {
      score += scoreWindow(
        [board[r][c], board[r][c + 1], board[r][c + 2], board[r][c + 3]],
        ai,
        opp,
      )
    }
  }

  // Vertical windows
  for (let c = 0; c < C4_COLS; c += 1) {
    for (let r = 0; r <= C4_ROWS - 4; r += 1) {
      score += scoreWindow(
        [board[r][c], board[r + 1][c], board[r + 2][c], board[r + 3][c]],
        ai,
        opp,
      )
    }
  }

  // Positive diagonals
  for (let r = 0; r <= C4_ROWS - 4; r += 1) {
    for (let c = 0; c <= C4_COLS - 4; c += 1) {
      score += scoreWindow(
        [
          board[r][c],
          board[r + 1][c + 1],
          board[r + 2][c + 2],
          board[r + 3][c + 3],
        ],
        ai,
        opp,
      )
    }
  }

  // Negative diagonals
  for (let r = 0; r <= C4_ROWS - 4; r += 1) {
    for (let c = 3; c < C4_COLS; c += 1) {
      score += scoreWindow(
        [
          board[r][c],
          board[r + 1][c - 1],
          board[r + 2][c - 2],
          board[r + 3][c - 3],
        ],
        ai,
        opp,
      )
    }
  }

  return score
}

function orderedValidColumns(board: C4Board): number[] {
  const valid = new Set(getValidColumns(board))
  return CENTER_ORDER.filter((c) => valid.has(c))
}

function minimax(
  board: C4Board,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  ai: C4Disc,
): number {
  const opp: C4Disc = ai === 'R' ? 'Y' : 'R'

  if (findWinningFour(board, ai)) return 100000 + depth * 100
  if (findWinningFour(board, opp)) return -100000 - depth * 100

  const cols = orderedValidColumns(board)
  if (cols.length === 0) return 0
  if (depth === 0) return evaluateBoard(board, ai)

  if (maximizing) {
    let best = -Infinity
    for (const col of cols) {
      const row = getDropRow(board, col)
      const next = cloneC4Board(board)
      next[row][col] = ai
      const val = minimax(next, depth - 1, alpha, beta, false, ai)
      if (val > best) best = val
      if (best > alpha) alpha = best
      if (beta <= alpha) break
    }
    return best
  }

  let best = Infinity
  for (const col of cols) {
    const row = getDropRow(board, col)
    const next = cloneC4Board(board)
    next[row][col] = opp
    const val = minimax(next, depth - 1, alpha, beta, true, ai)
    if (val < best) best = val
    if (best < beta) beta = best
    if (beta <= alpha) break
  }
  return best
}

export function chooseConnect4Column(
  board: C4Board,
  ai: C4Disc,
  difficulty: Connect4Difficulty,
): number | null {
  const cols = orderedValidColumns(board)
  if (cols.length === 0) return null
  if (cols.length === 1) return cols[0]

  if (difficulty === 'easy' && Math.random() < 0.45) {
    return cols[Math.floor(Math.random() * cols.length)]
  }

  const depth = DEPTH_BY_DIFFICULTY[difficulty]

  const scored = cols.map((col) => {
    const row = getDropRow(board, col)
    const next = cloneC4Board(board)
    next[row][col] = ai
    const raw = minimax(next, depth - 1, -Infinity, Infinity, false, ai)
    const jitter =
      difficulty === 'easy'
        ? (Math.random() - 0.5) * 60
        : difficulty === 'medium'
          ? (Math.random() - 0.5) * 12
          : 0
    return { col, score: raw + jitter }
  })

  scored.sort((a, b) => b.score - a.score)
  return scored[0].col
}
