import { chooseCheckersMove, type CheckersDifficulty } from './ai'
import type { CheckersBoard, CheckersColor } from './engine'

interface RequestMessage {
  id: number
  board: CheckersBoard
  player: CheckersColor
  difficulty: CheckersDifficulty
}

self.onmessage = (event: MessageEvent<RequestMessage>) => {
  const { id, board, player, difficulty } = event.data
  const move = chooseCheckersMove(board, player, difficulty)
  self.postMessage({ id, move })
}
