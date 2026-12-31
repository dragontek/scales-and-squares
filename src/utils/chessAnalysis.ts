import { Chess, type Move, type PieceSymbol } from 'chess.js'
import type { EngineEvaluation } from '../hooks/useStockfish'

export type MoveQuality = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'

export interface MoveAnalysis {
  moveSan: string
  quality: MoveQuality
  evalLabel: string
  evalCp: number | null
  mate: number | null
  deltaPawns: number | null
  bestMoveSan: string | null
  refutationSan: string | null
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

export function uciToSan(fen: string, uci: string | null | undefined): string | null {
  if (!uci || uci.length < 4) return null
  try {
    const temp = new Chess(fen)
    const from = uci.slice(0, 2)
    const to = uci.slice(2, 4)
    const promotion = uci.length > 4 ? uci[4] : undefined
    const move = temp.move({ from, to, promotion })
    return move ? move.san : null
  } catch {
    return null
  }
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

  const bestMoveSan =
    quality === 'best' ? null : uciToSan(preFen, preEval?.bestMove)
  const refutationSan = uciToSan(postFen, postEval?.pv?.[0])

  const history = gameAfterMove.history()
  const recentMoves = history.slice(-6)
  const { phase, materialSummary } = computeMaterialAndPhase(
    gameAfterMove,
    history.length,
  )

  const moveFacts: string[] = []
  if (move.san === 'O-O') {
    moveFacts.push('Castled kingside to tuck the king to safety')
  } else if (move.san === 'O-O-O') {
    moveFacts.push('Castled queenside')
  } else {
    moveFacts.push(
      `Moved ${PIECE_NAMES[move.piece]} from ${move.from} to ${move.to}`,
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
      ? ` (drops ${Math.abs(deltaPawns).toFixed(1)} pawns)`
      : ''

  let fallbackSummary: string
  if (gameAfterMove.isCheckmate()) {
    fallbackSummary = `Checkmate with ${move.san}! Clean finish.`
  } else if (quality === 'best') {
    fallbackSummary = `Strong choice — ${move.san} matches Stockfish's top line (${evalLabel}).`
  } else if (quality === 'good') {
    fallbackSummary = `Solid move (${evalLabel})${bestMoveSan ? `; ${bestMoveSan} was a touch sharper.` : '.'}`
  } else if (quality === 'inaccuracy') {
    fallbackSummary = `Slight inaccuracy${dropText}${bestMoveSan ? ` — ${bestMoveSan} kept better control.` : '.'}`
  } else if (quality === 'mistake') {
    fallbackSummary = `Mistake${dropText}${bestMoveSan ? `; ${bestMoveSan} was much stronger here` : ''}${refutationSan ? ` (watch out for ${refutationSan}).` : '.'}`
  } else {
    fallbackSummary = `Blunder${dropText}${bestMoveSan ? ` — ${bestMoveSan} was needed` : ''}${refutationSan ? `; Black can punish with ${refutationSan}.` : '.'}`
  }

  return {
    moveSan: move.san,
    quality,
    evalLabel,
    evalCp,
    mate,
    deltaPawns,
    bestMoveSan,
    refutationSan,
    phase,
    materialSummary,
    moveFacts,
    recentMoves,
    fallbackSummary,
  }
}
