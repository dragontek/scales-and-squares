export const C4_ROWS = 6
export const C4_COLS = 7

export type C4Disc = 'R' | 'Y'
export type C4Cell = C4Disc | null
export type C4Board = C4Cell[][]

export interface C4Coord {
  row: number
  col: number
}

export interface Connect4State {
  board: C4Board
  turn: C4Disc
  gameOver: boolean
  winner: C4Disc | 'draw' | null
  winningCells: C4Coord[]
  lastMove: C4Coord | null
  moveCount: number
}

export function createInitialConnect4State(): Connect4State {
  return {
    board: Array.from({ length: C4_ROWS }, () =>
      Array.from({ length: C4_COLS }, () => null),
    ),
    turn: 'R',
    gameOver: false,
    winner: null,
    winningCells: [],
    lastMove: null,
    moveCount: 0,
  }
}

export function cloneC4Board(board: C4Board): C4Board {
  return board.map((row) => [...row])
}

export function getDropRow(board: C4Board, col: number): number {
  if (col < 0 || col >= C4_COLS) return -1
  for (let r = C4_ROWS - 1; r >= 0; r -= 1) {
    if (board[r][col] === null) return r
  }
  return -1
}

export function getValidColumns(board: C4Board): number[] {
  const cols: number[] = []
  for (let c = 0; c < C4_COLS; c += 1) {
    if (board[0][c] === null) cols.push(c)
  }
  return cols
}

export function findWinningFour(
  board: C4Board,
  disc: C4Disc,
): C4Coord[] | null {
  const dirs: readonly [number, number][] = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ]

  for (let r = 0; r < C4_ROWS; r += 1) {
    for (let c = 0; c < C4_COLS; c += 1) {
      if (board[r][c] !== disc) continue
      for (const [dr, dc] of dirs) {
        const line: C4Coord[] = [{ row: r, col: c }]
        for (let k = 1; k < 4; k += 1) {
          const nr = r + dr * k
          const nc = c + dc * k
          if (
            nr < 0 ||
            nr >= C4_ROWS ||
            nc < 0 ||
            nc >= C4_COLS ||
            board[nr][nc] !== disc
          ) {
            break
          }
          line.push({ row: nr, col: nc })
        }
        if (line.length === 4) return line
      }
    }
  }
  return null
}

export function applyConnect4Move(
  state: Connect4State,
  col: number,
): Connect4State | null {
  if (state.gameOver) return null
  const row = getDropRow(state.board, col)
  if (row === -1) return null

  const nextBoard = cloneC4Board(state.board)
  nextBoard[row][col] = state.turn

  const winCells = findWinningFour(nextBoard, state.turn)
  if (winCells) {
    return {
      board: nextBoard,
      turn: state.turn === 'R' ? 'Y' : 'R',
      gameOver: true,
      winner: state.turn,
      winningCells: winCells,
      lastMove: { row, col },
      moveCount: state.moveCount + 1,
    }
  }

  const isDraw = getValidColumns(nextBoard).length === 0
  return {
    board: nextBoard,
    turn: state.turn === 'R' ? 'Y' : 'R',
    gameOver: isDraw,
    winner: isDraw ? 'draw' : null,
    winningCells: [],
    lastMove: { row, col },
    moveCount: state.moveCount + 1,
  }
}
