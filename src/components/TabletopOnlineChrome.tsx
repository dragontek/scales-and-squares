import type { OnlineGameRow } from '../lib/pocketbase'
import type { SpectatorInfo } from '../hooks/useMultiplayerGame'

export interface TabletopOnlineProps {
  game: OnlineGameRow
  myColor: 'w' | 'b' | null
  myRole: 'white' | 'black' | 'spectator' | null
  spectators: SpectatorInfo[]
  isBusy: boolean
  error: string | null
  onSubmitMove: (payload: Record<string, unknown>) => Promise<OnlineGameRow | null>
  onResign: () => Promise<void>
  onChallengeWinner: () => Promise<void>
  onShareRoom: () => void
  onLeaveRoom: () => void
}

export function getOnlineTabletopStatus(
  game: OnlineGameRow,
  myColor: 'w' | 'b' | null,
  seat1Label: string,
  seat2Label: string,
): string {
  if (game.status === 'waiting') {
    return 'Waiting for opponent to join...'
  }
  if (game.status === 'abandoned') {
    return game.endReason === 'aborted'
      ? 'Game aborted (too few moves — unrated)'
      : 'Room closed'
  }
  if (game.status === 'completed') {
    if (game.winner === 'draw') {
      return 'Draw!'
    }
    const iWon =
      (game.winner === 'white' && myColor === 'w') ||
      (game.winner === 'black' && myColor === 'b')
    const winnerName =
      game.winner === 'white'
        ? game.whiteName
        : (game.blackName ?? 'Opponent')
    const reason =
      game.endReason === 'resign' ? ' by resignation' : ''
    return iWon ? `You win${reason}!` : `${winnerName} wins${reason}!`
  }

  const isMyTurn = myColor !== null && game.turn === myColor
  if (isMyTurn) {
    return `Your turn (${myColor === 'w' ? seat1Label : seat2Label})`
  }
  const activeName =
    game.turn === 'w' ? game.whiteName : (game.blackName ?? 'opponent')
  return `Waiting for ${activeName}...`
}

export function OnlineWaitingBanner({
  online,
}: {
  online: TabletopOnlineProps
}) {
  if (online.game.status !== 'waiting' || !online.game.roomCode) return null
  return (
    <div className="room-invite-banner">
      <div>
        <span className="panel-meta">Share Room Code</span>
        <strong className="room-code-display">{online.game.roomCode}</strong>
      </div>
      <button
        type="button"
        className="btn btn-primary btn-sm"
        onClick={online.onShareRoom}
      >
        QR / Share Room
      </button>
    </div>
  )
}

export function OnlineControlsBar({
  online,
  seat1Label,
  seat2Label,
}: {
  online: TabletopOnlineProps
  seat1Label: string
  seat2Label: string
}) {
  const { game, myColor, myRole, spectators, isBusy } = online
  const isWinner =
    (game.winner === 'white' && myColor === 'w') ||
    (game.winner === 'black' && myColor === 'b')

  return (
    <div className="controls-bar">
      <div className="action-buttons">
        {game.status === 'completed' ? (
          <>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void online.onChallengeWinner()}
              disabled={isBusy}
            >
              {myRole === 'spectator'
                ? '⚔ Challenge Winner'
                : isWinner
                  ? 'Rematch'
                  : '⚔ Challenge Winner'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={online.onLeaveRoom}
            >
              Leave Room
            </button>
          </>
        ) : myRole === 'spectator' ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={online.onLeaveRoom}
          >
            Leave Room
          </button>
        ) : game.status === 'active' || game.status === 'waiting' ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void online.onResign()}
            disabled={isBusy}
          >
            {game.status === 'waiting' ? 'Cancel Room' : 'Resign'}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            onClick={online.onLeaveRoom}
          >
            Back to Hub
          </button>
        )}
      </div>

      <span className="panel-meta">
        {myRole === 'spectator'
          ? 'Spectating live'
          : `Playing as ${myColor === 'b' ? seat2Label : seat1Label}`}
        {game.isRated ? ' · Rated' : ' · Friendly (Unrated)'}
        {spectators.length > 0 ? ` · ${spectators.length} watching` : ''}
      </span>
    </div>
  )
}
