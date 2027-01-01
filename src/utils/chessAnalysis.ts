import { Chess, type Move, type PieceSymbol } from 'chess.js'
import type { EngineEvaluation } from '../hooks/useStockfish'

export type MoveQuality = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'

export interface MoveAnalysis {
  moveSan: string
  moveLabel: string
  movePlain: string
  quality: MoveQuality
  evalLabel: string
  evalCp: number | null
  mate: number | null
  deltaPawns: number | null
  bestMoveSan: string | null
  bestMoveLabel: string | null
  bestMovePlain: string | null
  refutationSan: string | null
  refutationPlain: string | null
  phase: 'opening' | 'middlegame' | 'endgame'
  materialSummary: string
  moveFacts: string[]
  recentMoves: string[]
  fallbackSummary: string
}

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
}

function capitalize(text: string): string {
  return text ? `${text[0].toUpperCase()}${text.slice(1)}` : text
}

/** Short beginner-friendly badge label, e.g. "Bishop takes h3" or "Castle kingside" */
export function formatShortMoveLabel(move: Move): string {
  if (move.san === 'O-O' || move.san === 'O-O+' || move.san === 'O-O#') {
    return 'Castle kingside'
  }
  if (move.san === 'O-O-O' || move.san === 'O-O-O+' || move.san === 'O-O-O#') {
    return 'Castle queenside'
  }
  const piece = capitalize(PIECE_NAMES[move.piece])
  if (move.promotion) {
    return `Pawn to ${move.to} (${PIECE_NAMES[move.promotion]})`
  }
  if (move.captured) {
    return `${piece} takes ${move.to}`
  }
  return `${piece} to ${move.to}`
}

/** Natural spoken English phrase for a move, suitable for beginners and TTS */
export function formatNaturalMove(
  move: Move,
  perspective: 'player' | 'opponent',
): string {
  const actor = perspective === 'player' ? 'your' : 'their'
  const target = perspective === 'player' ? 'their' : 'your'

  if (move.san.startsWith('O-O-O')) {
    return 'castling queenside'
  }
  if (move.san.startsWith('O-O')) {
    return 'castling kingside'
  }

  const pieceName = PIECE_NAMES[move.piece]
  if (move.promotion) {
    const promoName = PIECE_NAMES[move.promotion]
    if (move.captured) {
      return `capturing on ${move.to} and promoting to a ${promoName}`
    }
    return `promoting ${actor} pawn to a ${promoName} on ${move.to}`
  }

  if (move.captured) {
    const capturedName = PIECE_NAMES[move.captured]
    return `taking ${target} ${capturedName} on ${move.to} with ${actor} ${pieceName}`
  }

  const verb = move.piece === 'p' ? 'pushing' : 'moving'
  return `${verb} ${actor} ${pieceName} to ${move.to}`
}

function uciToMove(fen: string, uci: string | null | undefined): Move | null {
  if (!uci || uci.length < 4) return null
  try {
    const temp = new Chess(fen)
    const from = uci.slice(0, 2)
    const to = uci.slice(2, 4)
    const promotion = uci.length > 4 ? uci[4] : undefined
    return temp.move({ from, to, promotion }) ?? null
  } catch {
    return null
  }
}

export function uciToSan(fen: string, uci: string | null | undefined): string | null {
  return uciToMove(fen, uci)?.san ?? null
}

export function formatEvalLabel(evalCp: number | null, mate: number | null): string {
  if (mate !== null) {
    return mate > 0 ? `+M${mate}` : `-M${Math.abs(mate)}`
  }
  if (evalCp === null) return '0.0'
  const pawns = evalCp / 100
  const sign = pawns > 0 ? '+' : ''
  return `${sign}${pawns.toFixed(1)}`
}

function evalToComparableCp(ev: EngineEvaluation | null): number | null {
  if (!ev) return null
  if (ev.mate !== null) {
    return ev.mate > 0 ? 10000 - ev.mate * 10 : -10000 - ev.mate * 10
  }
  return ev.evalCp
}

function classifyWhiteMove(
  playedUci: string,
  preEval: EngineEvaluation | null,
  postEval: EngineEvaluation | null,
): { quality: MoveQuality; deltaPawns: number | null } {
  if (preEval?.bestMove && preEval.bestMove === playedUci) {
    const preCp = evalToComparableCp(preEval)
    const postCp = evalToComparableCp(postEval)
    const delta =
      preCp !== null && postCp !== null ? (postCp - preCp) / 100 : 0
    return { quality: 'best', deltaPawns: Number(delta.toFixed(2)) }
  }

  const preCp = evalToComparableCp(preEval)
  const postCp = evalToComparableCp(postEval)

  if (preCp === null || postCp === null) {
    return { quality: 'good', deltaPawns: null }
  }

  const deltaCp = postCp - preCp
  const deltaPawns = Number((deltaCp / 100).toFixed(2))

  if (deltaCp >= -25) return { quality: 'best', deltaPawns }
  if (deltaCp >= -65) return { quality: 'good', deltaPawns }
  if (deltaCp >= -135) return { quality: 'inaccuracy', deltaPawns }
  if (deltaCp >= -260) return { quality: 'mistake', deltaPawns }
  return { quality: 'blunder', deltaPawns }
}

function computeMaterialAndPhase(
  game: Chess,
  plyCount: number,
): {
  phase: 'opening' | 'middlegame' | 'endgame'
  materialSummary: string
} {
  let whiteMat = 0
  let blackMat = 0
  let queens = 0
  let nonPawnPieces = 0

  for (const row of game.board()) {
    for (const cell of row) {
      if (!cell || cell.type === 'k') continue
      const val = PIECE_VALUES[cell.type]
      if (cell.color === 'w') whiteMat += val
      else blackMat += val
      if (cell.type === 'q') queens += 1
      if (cell.type !== 'p') nonPawnPieces += 1
    }
  }

  const diff = whiteMat - blackMat
  const materialSummary =
    diff === 0
      ? 'Material equal'
      : diff > 0
        ? `White up +${diff}`
        : `Black up +${Math.abs(diff)}`

  let phase: 'opening' | 'middlegame' | 'endgame' = 'middlegame'
  if (plyCount <= 12) {
    phase = 'opening'
  } else if (queens === 0 || nonPawnPieces <= 6) {
    phase = 'endgame'
  }

  return { phase, materialSummary }
}

export function buildMoveAnalysis(params: {
  move: Move
  preFen: string
  postFen: string
  gameAfterMove: Chess
  preEval: EngineEvaluation | null
  postEval: EngineEvaluation | null
}): MoveAnalysis {
  const { move, preFen, postFen, gameAfterMove, preEval, postEval } = params
  const playedUci = `${move.from}${move.to}${move.promotion ?? ''}`
  const { quality, deltaPawns } = classifyWhiteMove(playedUci, preEval, postEval)

  const evalCp = postEval?.evalCp ?? null
  const mate = postEval?.mate ?? null
  const evalLabel = formatEvalLabel(evalCp, mate)

  const bestMoveObj =
    quality === 'best' ? null : uciToMove(preFen, preEval?.bestMove)
  const refutationObj = uciToMove(postFen, postEval?.pv?.[0])

  const moveLabel = formatShortMoveLabel(move)
  const movePlain = formatNaturalMove(move, 'player')
  const bestMoveSan = bestMoveObj?.san ?? null
  const bestMoveLabel = bestMoveObj ? formatShortMoveLabel(bestMoveObj) : null
  const bestMovePlain = bestMoveObj
    ? formatNaturalMove(bestMoveObj, 'player')
    : null
  const refutationSan = refutationObj?.san ?? null
  const refutationPlain = refutationObj
    ? formatNaturalMove(refutationObj, 'opponent')
    : null

  const history = gameAfterMove.history()
  const recentMoves = history.slice(-6)
  const { phase, materialSummary } = computeMaterialAndPhase(
    gameAfterMove,
    history.length,
  )

  const moveFacts: string[] = []
  if (move.san.startsWith('O-O-O')) {
    moveFacts.push('Castled queenside')
  } else if (move.san.startsWith('O-O')) {
    moveFacts.push('Castled kingside to tuck the king to safety')
  } else {
    moveFacts.push(
      `Moved your ${PIECE_NAMES[move.piece]} from ${move.from} to ${move.to}`,
    )
  }

  if (move.captured) {
    moveFacts.push(`Captured Black's ${PIECE_NAMES[move.captured]} on ${move.to}`)
  }
  if (move.promotion) {
    moveFacts.push(`Promoted pawn to a ${PIECE_NAMES[move.promotion]}`)
  }
  if (gameAfterMove.isCheckmate()) {
    moveFacts.push('Delivered checkmate!')
  } else if (gameAfterMove.inCheck()) {
    moveFacts.push('Put Black in check')
  }

  const dropText =
    deltaPawns !== null && deltaPawns < -0.5
      ? ` (costs about ${Math.abs(deltaPawns).toFixed(1)} pawns of advantage)`
      : ''

  let fallbackSummary: string
  if (gameAfterMove.isCheckmate()) {
    fallbackSummary = `Checkmate! ${capitalize(movePlain)} sealed the win cleanly.`
  } else if (quality === 'best') {
    fallbackSummary = `Great choice — ${movePlain} was the strongest move on the board.`
  } else if (quality === 'good') {
    fallbackSummary = `Solid move${bestMovePlain ? `, though ${bestMovePlain} was a touch sharper.` : '.'}`
  } else if (quality === 'inaccuracy') {
    fallbackSummary = `Small slip${dropText}${bestMovePlain ? ` — ${bestMovePlain} kept better control.` : '.'}`
  } else if (quality === 'mistake') {
    fallbackSummary = `Careful there${dropText}${bestMovePlain ? ` — ${bestMovePlain} was much stronger` : ''}${refutationPlain ? `, and watch out for Black ${refutationPlain}.` : '.'}`
  } else {
    fallbackSummary = `Tough break${dropText}${bestMovePlain ? ` — ${bestMovePlain} was needed here` : ''}${refutationPlain ? `, because Black can answer by ${refutationPlain}.` : '.'}`
  }

  return {
    moveSan: move.san,
    moveLabel,
    movePlain,
    quality,
    evalLabel,
    evalCp,
    mate,
    deltaPawns,
    bestMoveSan,
    bestMoveLabel,
    bestMovePlain,
    refutationSan,
    refutationPlain,
    phase,
    materialSummary,
    moveFacts,
    recentMoves,
    fallbackSummary,
  }
}
