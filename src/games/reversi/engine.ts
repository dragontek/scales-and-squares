export type ReversiDisc = 'B' | 'W'
export type ReversiCell = ReversiDisc | null
export type ReversiBoard = ReversiCell[][]

export interface ReversiMove {
  row: number
  col: number
}

export interface ReversiState {
  board: ReversiBoard
  turn: ReversiDisc
  gameOver: boolean
  winner: ReversiDisc | 'draw' | null
  lastMove: ReversiMove | null
  lastFlips: ReversiMove[]
  passedBy: ReversiDisc | null
  moveCount: number
}

const DIRECTIONS: readonly [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
]

export function opponentOf(player: ReversiDisc): ReversiDisc {
  return player === 'B' ? 'W' : 'B'
}

export function cloneBoard(board: ReversiBoard): ReversiBoard {
  return board.map((row) => [...row])
}

export function createInitialReversiState(): ReversiState {
  const board: ReversiBoard = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => null),
  )
  board[3][3] = 'W'
  board[3][4] = 'B'
  board[4][3] = 'B'
  board[4][4] = 'W'

  return {
    board,
    turn: 'B',
    gameOver: false,
    winner: null,
    lastMove: null,
    lastFlips: [],
    passedBy: null,
    moveCount: 0,
  }
}

export function getFlipsForMove(
  board: ReversiBoard,
  row: number,
  col: number,
  player: ReversiDisc,
): ReversiMove[] {
  if (row < 0 || row >= 8 || col < 0 || col >= 8 || board[row][col] !== null) {
    return []
  }

  const opp = opponentOf(player)
  const flips: ReversiMove[] = []

  for (const [dr, dc] of DIRECTIONS) {
    const line: ReversiMove[] = []
    let r = row + dr
    let c = col + dc

    while (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r][c] === opp) {
      line.push({ row: r, col: c })
      r += dr
      c += dc
    }

    if (
      line.length > 0 &&
      r >= 0 &&
      r < 8 &&
      c >= 0 &&
      c < 8 &&
      board[r][c] === player
    ) {
      flips.push(...line)
    }
  }

  return flips
}

export function getValidMoves(
  board: ReversiBoard,
  player: ReversiDisc,
): ReversiMove[] {
  const moves: ReversiMove[] = []
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      if (getFlipsForMove(board, r, c, player).length > 0) {
        moves.push({ row: r, col: c })
      }
    }
  }
  return moves
}

export function countDiscs(board: ReversiBoard): {
  black: number
  white: number
  empty: number
} {
  let black = 0
  let white = 0
  let empty = 0

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = board[r][c]
      if (cell === 'B') black += 1
      else if (cell === 'W') white += 1
      else empty += 1
    }
  }

  return { black, white, empty }
}

export function applyReversiMove(
  state: ReversiState,
  row: number,
  col: number,
): ReversiState | null {
  if (state.gameOver) return null

  const flips = getFlipsForMove(state.board, row, col, state.turn)
  if (flips.length === 0) return null

  const nextBoard = cloneBoard(state.board)
  nextBoard[row][col] = state.turn
  for (const flip of flips) {
    nextBoard[flip.row][flip.col] = state.turn
  }

  const nextPlayer = opponentOf(state.turn)
  const nextMoves = getValidMoves(nextBoard, nextPlayer)
  if (nextMoves.length > 0) {
    return {
      board: nextBoard,
      turn: nextPlayer,
      gameOver: false,
      winner: null,
      lastMove: { row, col },
      lastFlips: flips,
      passedBy: null,
      moveCount: state.moveCount + 1,
    }
  }

  // Opponent has no moves -> check if current player can move again
  const currentMoves = getValidMoves(nextBoard, state.turn)
  if (currentMoves.length > 0) {
    return {
      board: nextBoard,
      turn: state.turn,
      gameOver: false,
      winner: null,
      lastMove: { row, col },
      lastFlips: flips,
      passedBy: nextPlayer,
      moveCount: state.moveCount + 1,
    }
  }

  // Neither player can move -> game over
  const { black, white } = countDiscs(nextBoard)
  const winner: ReversiDisc | 'draw' =
    black > white ? 'B' : white > black ? 'W' : 'draw'

  return {
    board: nextBoard,
    turn: nextPlayer,
    gameOver: true,
    winner,
    lastMove: { row, col },
    lastFlips: flips,
    passedBy: null,
    moveCount: state.moveCount + 1,
  }
}
