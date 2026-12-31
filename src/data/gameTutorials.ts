import type { HubGameId } from '../components/StartScreen'

export interface GameTutorial {
  id: HubGameId
  title: string
  tagline: string
  goal: string
  rules: string[]
  tips: string[]
  narration: string
}

export const GAME_TUTORIALS: Record<HubGameId, GameTutorial> = {
  chess: {
    id: 'chess',
    title: 'Chess',
    tagline: 'The royal game of strategy and tactics',
    goal: 'Trap the opposing King in checkmate so it has no legal escape.',
    rules: [
      'White moves first. Tap a piece to see its legal squares, or drag it directly onto a square.',
      'Pawns move forward 1 square (or 2 on their first move) and capture diagonally. Reaching the far rank promotes a pawn to a Queen.',
      'Knights jump in an L-shape; Bishops glide diagonally; Rooks move straight; the Queen moves any direction; the King moves 1 square.',
      'You cannot leave your own King in check. Games end in checkmate, stalemate, insufficient material, threefold repetition, or the 50-move rule.',
    ],
    tips: [
      'Control the four centre squares (d4, e4, d5, e5) early and develop your knights and bishops before moving the same piece twice.',
      'Castle early to tuck your King away safely and connect your rooks.',
      'Turn on the Local AI Coach in Settings for move-by-move Stockfish feedback.',
    ],
    narration:
      'Welcome to Chess! Your goal is to checkmate the opposing King so it cannot escape attack. White moves first, and you can either drag a piece or tap it to see every legal square. In the opening, fight for the centre squares, develop your knights and bishops quickly, and castle early to keep your King safe.',
  },

  reversi: {
    id: 'reversi',
    title: 'Reversi (Othello)',
    tagline: 'A minute to learn, a lifetime to master',
    goal: 'Finish the match with more discs of your colour on the 8×8 board.',
    rules: [
      'Black moves first. Four discs start in the centre in a diagonal pattern.',
      'Every move must sandwich one or more opponent discs in a straight line (horizontally, vertically, or diagonally) between your new disc and another of your own.',
      'All sandwiched opponent discs immediately flip to your colour!',
      'If a player has no legal move, their turn passes automatically. The game ends when the board is full or neither player can move.',
    ],
    tips: [
      'Corners are gold — once you claim a corner disc, it can never be flipped back.',
      'Be cautious about playing on the squares directly touching an empty corner, as they often hand the corner to your opponent.',
      'Having fewer discs early is often fine — focus on mobility and edges until the late game.',
    ],
    narration:
      'Welcome to Reversi, also known as Othello! The goal is to finish with more discs of your colour on the board. On your turn, place a disc on any highlighted square to trap one or more of your opponent’s discs in a straight line, flipping them all to your colour. Here is a pub secret: fight hard for the four corners, because a corner disc can never be flipped, and avoid gifting away the squares right beside an empty corner.',
  },

  connect4: {
    id: 'connect4',
    title: 'Connect Four',
    tagline: 'Classic pub vertical four-in-a-row',
    goal: 'Be the first to line up four of your discs horizontally, vertically, or diagonally.',
    rules: [
      'Crimson drops first. Tap any column to drop a disc into its lowest open slot.',
      'Players take turns dropping one disc per turn.',
      'The first player to connect four discs in a row — across, down, or diagonally — wins immediately.',
      'If all 42 slots fill up with no four-in-a-row, the game ends in a draw.',
    ],
    tips: [
      'Own the middle column — it participates in far more winning lines than the outer edges.',
      'Build double threats (two ways to win on the next turn) so your opponent can only block one.',
      'Watch out for playing directly beneath a square that hands your opponent a winning drop!',
    ],
    narration:
      'Welcome to Connect Four! Drop your discs into any column to land in the lowest open space, and be the first to line up four in a row horizontally, vertically, or diagonally. Control the centre column early, look for double threats your opponent cannot both block, and never accidentally gift them a winning spot right above your own disc.',
  },

  checkers: {
    id: 'checkers',
    title: 'Checkers (Draughts)',
    tagline: 'Traditional 8×8 American Draughts',
    goal: 'Capture all of your opponent’s pieces or leave them with no legal moves.',
    rules: [
      'Crimson moves first. All play happens on the dark squares.',
      'Regular pieces move diagonally forward 1 square. Captures jump diagonally over an adjacent opponent piece into an empty square beyond.',
      'Captures are mandatory! If a jump is available, you must take it — including multi-jump chains in a single turn.',
      'Reach the opponent’s back row to crown your piece a King, which can move and jump both forward and backward.',
    ],
    tips: [
      'Keep your back row guarded for as long as possible to stop your opponent from crowning Kings.',
      'Control the centre of the board — pieces stuck on the side edges have half as many moves.',
      'Look ahead for forced-jump traps: you can sacrifice one piece to set up a double jump back!',
    ],
    narration:
      'Welcome to Checkers, also called Draughts! Play takes place on the dark squares, and your goal is to capture all opponent pieces or block them from moving. Remember that jumps are mandatory, and reaching the far row crowns your piece a King that can move both forward and backward. Keep your back row defended early and hold the centre of the board.',
  },
}
