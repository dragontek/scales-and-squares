import { chooseReversiMove, type ReversiDifficulty } from './ai'
import type { ReversiBoard, ReversiDisc } from './engine'

interface RequestMessage {
  id: number
  board: ReversiBoard
  player: ReversiDisc
  difficulty: ReversiDifficulty
}

self.onmessage = (event: MessageEvent<RequestMessage>) => {
  const { id, board, player, difficulty } = event.data
  const move = chooseReversiMove(board, player, difficulty)
  self.postMessage({ id, move })
}
