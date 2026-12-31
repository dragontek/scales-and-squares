import { chooseConnect4Column, type Connect4Difficulty } from './ai'
import type { C4Board, C4Disc } from './engine'

interface RequestMessage {
  id: number
  board: C4Board
  player: C4Disc
  difficulty: Connect4Difficulty
}

self.onmessage = (event: MessageEvent<RequestMessage>) => {
  const { id, board, player, difficulty } = event.data
  const col = chooseConnect4Column(board, player, difficulty)
  self.postMessage({ id, col })
}
