export type CheckersColor = 'R' | 'B'

export interface CheckersPiece {
  color: CheckersColor
  king: boolean
}

export type CheckersCell = CheckersPiece | null
export type CheckersBoard = CheckersCell[][]

export interface CheckersCoord {
  row: number
  col: number
}

export interface CheckersMove {
  from: CheckersCoord
  to: CheckersCoord
  captures: CheckersCoord[]
}

export interface CheckersState {
  board: CheckersBoard
  turn: CheckersColor
  gameOver: boolean
  winner: CheckersColor | null
  lastMove: CheckersMove | null
  moveCount: number
}

export function cloneCheckersBoard(board: CheckersBoard): CheckersBoard {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)))
}

export function createInitialCheckersState(): CheckersState {
  const board: CheckersBoard = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => null),
  )

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      if ((r + c) % 2 !== 1) continue
      if (r < 3) board[r][c] = { color: 'B', king: false }
      else if (r > 4) board[r][c] = { color: 'R', king: false }
    }
  }

  return {
    board,
    turn: 'R',
    gameOver: false,
    winner: null,
    lastMove: null,
    moveCount: 0,
  }
}

function getMoveDirections(piece: CheckersPiece): readonly [number, number][] {
  if (piece.king) {
    return [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]
  }
  return piece.color === 'R'
    ? [
        [-1, -1],
        [-1, 1],
      ]
    : [
        [1, -1],
        [1, 1],
      ]
}

function findJumpSequences(
  board: CheckersBoard,
  row: number,
  col: number,
  piece: CheckersPiece,
  origin: CheckersCoord,
  capturedSoFar: CheckersCoord[],
): CheckersMove[] {
  const dirs = getMoveDirections(piece)
  const results: CheckersMove[] = []

  for (const [dr, dc] of dirs) {
    const midR = row + dr
    const midC = col + dc
    const landR = row + dr * 2
    const landC = col + dc * 2

    if (landR < 0 || landR >= 8 || landC < 0 || landC >= 8) continue
    const midPiece = board[midR][midC]
    if (!midPiece || midPiece.color === piece.color) continue
    if (board[landR][landC] !== null) continue

    const nextBoard = cloneCheckersBoard(board)
    const promoted =
      piece.king ||
      (piece.color === 'R' && landR === 0) ||
      (piece.color === 'B' && landR === 7)
    const movedPiece: CheckersPiece = { color: piece.color, king: promoted }

    nextBoard[row][col] = null
    nextBoard[midR][midC] = null
    nextBoard[landR][landC] = movedPiece

    const nextCaptures = [...capturedSoFar, { row: midR, col: midC }]

    // In standard American Draughts, crowning ends the turn
    if (!piece.king && promoted) {
      results.push({
        from: origin,
        to: { row: landR, col: landC },
        captures: nextCaptures,
      })
      continue
    }

    const continuations = findJumpSequences(
      nextBoard,
      landR,
      landC,
      movedPiece,
      origin,
      nextCaptures,
    )

    if (continuations.length > 0) {
      results.push(...continuations)
    } else {
      results.push({
        from: origin,
        to: { row: landR, col: landC },
        captures: nextCaptures,
      })
    }
  }

  return results
}

export function getLegalCheckersMoves(
  board: CheckersBoard,
  player: CheckersColor,
): CheckersMove[] {
  const jumps: CheckersMove[] = []
  const steps: CheckersMove[] = []

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = board[r][c]
      if (!piece || piece.color !== player) continue

      const pieceJumps = findJumpSequences(
        board,
        r,
        c,
        piece,
        { row: r, col: c },
        [],
      )
      if (pieceJumps.length > 0) {
        jumps.push(...pieceJumps)
        continue
      }

      if (jumps.length > 0) continue

      for (const [dr, dc] of getMoveDirections(piece)) {
        const nr = r + dr
        const nc = c + dc
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr][nc] === null) {
          steps.push({
            from: { row: r, col: c },
            to: { row: nr, col: nc },
            captures: [],
          })
        }
      }
    }
  }

  // Mandatory capture rule
  return jumps.length > 0 ? jumps : steps
}

export function applyCheckersMove(
  state: CheckersState,
  move: CheckersMove,
): CheckersState | null {
  if (state.gameOver) return null

  const piece = state.board[move.from.row][move.from.col]
  if (!piece || piece.color !== state.turn) return null

  const nextBoard = cloneCheckersBoard(state.board)
  const promoted =
    piece.king ||
    (piece.color === 'R' && move.to.row === 0) ||
    (piece.color === 'B' && move.to.row === 7)

  nextBoard[move.from.row][move.from.col] = null
  for (const cap of move.captures) {
    nextBoard[cap.row][cap.col] = null
  }
  nextBoard[move.to.row][move.to.col] = { color: piece.color, king: promoted }

  const nextPlayer: CheckersColor = state.turn === 'R' ? 'B' : 'R'
  const nextMoves = getLegalCheckersMoves(nextBoard, nextPlayer)

  return {
    board: nextBoard,
    turn: nextPlayer,
    gameOver: nextMoves.length === 0,
    winner: nextMoves.length === 0 ? state.turn : null,
    lastMove: move,
    moveCount: state.moveCount + 1,
  }
}

export function countCheckersPieces(board: CheckersBoard): {
  red: number
  black: number
} {
  let red = 0
  let black = 0
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = board[r][c]
      if (cell?.color === 'R') red += 1
      else if (cell?.color === 'B') black += 1
    }
  }
  return { red, black }
}
