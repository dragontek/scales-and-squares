import { useCallback, useState } from 'react'
import { fetchLeaderboard, type ProfileRow } from '../lib/appwrite'

interface StartScreenProps {
  hasActiveGame: boolean
  isEngineReady: boolean
  isOnline: boolean
  isAppwriteConfigured: boolean
  difficultyLabel: string
  coachLoaded: boolean
  voiceLoaded: boolean
  displayName: string
  onDisplayNameChange: (name: string) => void
  initialRoomCode: string
  isAuthenticating: boolean
  isMultiplayerBusy: boolean
  isSearchingMatch: boolean
  multiplayerError: string | null
  onNewGame: () => void
  onResumeGame: () => void
  onOpenSettings: () => void
  onCreateRoom: () => void
  onJoinRoom: (code: string) => void
  onStartQuickMatch: () => void
  onCancelQuickMatch: () => void
}

export function StartScreen({
  hasActiveGame,
  isEngineReady,
  isOnline,
  isAppwriteConfigured,
  difficultyLabel,
  coachLoaded,
  voiceLoaded,
  displayName,
  onDisplayNameChange,
  initialRoomCode,
  isAuthenticating,
  isMultiplayerBusy,
  isSearchingMatch,
  multiplayerError,
  onNewGame,
  onResumeGame,
  onOpenSettings,
  onCreateRoom,
  onJoinRoom,
  onStartQuickMatch,
  onCancelQuickMatch,
}: StartScreenProps) {
  const [showFindGame, setShowFindGame] = useState(Boolean(initialRoomCode))
  const [roomCode, setRoomCode] = useState(initialRoomCode)
  const [showLeaderboard, setShowLeaderboard] = useState(false)
  const [leaderboard, setLeaderboard] = useState<ProfileRow[]>([])
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false)
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null)

  const canUseMultiplayer = isOnline && isAppwriteConfigured
  const actionDisabled =
    !canUseMultiplayer || isAuthenticating || isMultiplayerBusy

  const loadLeaderboard = useCallback(async () => {
    if (!canUseMultiplayer) return
    setLoadingLeaderboard(true)
    setLeaderboardError(null)
    try {
      const rows = await fetchLeaderboard(25)
      setLeaderboard(rows)
    } catch (err) {
      setLeaderboardError(
        err instanceof Error ? err.message : 'Could not load leaderboard.',
      )
    } finally {
      setLoadingLeaderboard(false)
    }
  }, [canUseMultiplayer])

  const handleToggleLeaderboard = () => {
    const next = !showLeaderboard
    setShowLeaderboard(next)
    if (next && leaderboard.length === 0) {
      void loadLeaderboard()
    }
  }

  return (
    <main className="start-screen">
      <div className="start-hero">
        <img
          src={`${import.meta.env.BASE_URL}favicon.svg`}
          alt=""
          width={68}
          height={68}
          className="start-logo"
        />
        <h1>Chess PWA</h1>
        <p className="start-tagline">
          Play offline against Stockfish, train with an on-device AI Coach, or
          challenge players online.
        </p>

        <div className="start-badges">
          <span className={`pill ${isEngineReady ? 'pill-ok' : 'pill-warn'}`}>
            {isEngineReady ? 'Stockfish Ready' : 'Loading Engine...'}
          </span>
          <span className={`pill ${isOnline ? 'pill-muted' : 'pill-offline'}`}>
            {isOnline ? 'Online' : 'Offline Mode'}
          </span>
        </div>
      </div>

      <nav className="start-menu" aria-label="Main menu">
        {hasActiveGame && (
          <button
            type="button"
            className="menu-card menu-card-primary"
            onClick={onResumeGame}
          >
            <span className="menu-card-icon" aria-hidden="true">
              ▶
            </span>
            <span className="menu-card-body">
              <span className="menu-card-title">Resume Game</span>
              <span className="menu-card-desc">
                Continue your match in progress
              </span>
            </span>
          </button>
        )}

        <button
          type="button"
          className={`menu-card ${hasActiveGame ? '' : 'menu-card-primary'}`}
          onClick={onNewGame}
        >
          <span className="menu-card-icon" aria-hidden="true">
            ♞
          </span>
          <span className="menu-card-body">
            <span className="menu-card-title">New Game</span>
            <span className="menu-card-desc">
              Play vs. Stockfish ({difficultyLabel}) · Works offline
            </span>
          </span>
        </button>

        <button
          type="button"
          className="menu-card"
          onClick={() => setShowFindGame((prev) => !prev)}
          aria-expanded={showFindGame}
        >
          <span className="menu-card-icon" aria-hidden="true">
            ⚔
          </span>
          <span className="menu-card-body">
            <span className="menu-card-title">
              Find Game
              {!isAppwriteConfigured && (
                <span className="coming-soon-tag">Setup Needed</span>
              )}
            </span>
            <span className="menu-card-desc">
              Room codes, Elo/W-L matchmaking &amp; leaderboards
            </span>
          </span>
        </button>

        {showFindGame && (
          <section className="find-game-preview" aria-label="Online multiplayer">
            {!isAppwriteConfigured ? (
              <p className="find-game-note">
                Add <code>VITE_APPWRITE_ENDPOINT</code> and{' '}
                <code>VITE_APPWRITE_PROJECT_ID</code> (see{' '}
                <code>.env.example</code> and <code>appwrite.config.json</code>) to
                activate live Appwrite multiplayer.
              </p>
            ) : !isOnline ? (
              <p className="find-game-note">
                You&apos;re currently offline. Reconnect to play online PvP or
                view leaderboards.
              </p>
            ) : null}

            <label className="drawer-field">
              <span>Player Name</span>
              <input
                type="text"
                className="room-code-input"
                placeholder="Enter your display name"
                value={displayName}
                onChange={(e) => onDisplayNameChange(e.target.value)}
                maxLength={24}
              />
            </label>

            {multiplayerError && (
              <div className="alert-error" role="alert">
                {multiplayerError}
              </div>
            )}

            <div className="find-game-row">
              <input
                type="text"
                className="room-code-input"
                placeholder="Room code (e.g. K7M9P2)"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                maxLength={8}
                aria-label="Room code"
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={actionDisabled || !roomCode.trim()}
                onClick={() => onJoinRoom(roomCode.trim())}
              >
                Join Room
              </button>
            </div>

            <div className="find-game-actions">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={actionDisabled || isSearchingMatch}
                onClick={onCreateRoom}
              >
                Create Room
              </button>

              {isSearchingMatch ? (
                <button
                  type="button"
                  className="btn btn-accent"
                  onClick={onCancelQuickMatch}
                >
                  Searching... (Cancel)
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={actionDisabled}
                  onClick={onStartQuickMatch}
                >
                  Quick Match
                </button>
              )}
            </div>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={!canUseMultiplayer}
              onClick={handleToggleLeaderboard}
            >
              {showLeaderboard ? 'Hide Leaderboards' : '🏆 View Leaderboards'}
            </button>

            {showLeaderboard && (
              <div className="leaderboard-box">
                <div className="leaderboard-header">
                  <strong>Top Players</strong>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void loadLeaderboard()}
                    disabled={loadingLeaderboard}
                  >
                    {loadingLeaderboard ? 'Loading...' : 'Refresh'}
                  </button>
                </div>

                {leaderboardError && (
                  <div className="alert-error" role="alert">
                    {leaderboardError}
                  </div>
                )}

                {leaderboard.length === 0 && !loadingLeaderboard ? (
                  <p className="find-game-note">
                    No ranked games recorded yet. Play a Quick Match to claim #1!
                  </p>
                ) : (
                  <div className="table-wrapper leaderboard-table-wrap">
                    <table className="move-table">
                      <thead>
                        <tr>
                          <th scope="col">#</th>
                          <th scope="col">Player</th>
                          <th scope="col">Elo</th>
                          <th scope="col">W-L-D</th>
                        </tr>
                      </thead>
                      <tbody>
                        {leaderboard.map((row, idx) => (
                          <tr key={row.$id}>
                            <th scope="row">{idx + 1}</th>
                            <td>{row.displayName}</td>
                            <td>{row.rating}</td>
                            <td>
                              {row.wins}-{row.losses}-{row.draws}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        <button
          type="button"
          className="menu-card"
          onClick={onOpenSettings}
        >
          <span className="menu-card-icon" aria-hidden="true">
            ⚙
          </span>
          <span className="menu-card-body">
            <span className="menu-card-title">Settings</span>
            <span className="menu-card-desc">
              Difficulty · AI Coach ({coachLoaded ? 'Active' : 'Off'}) · Voice (
              {voiceLoaded ? 'Active' : 'Off'})
            </span>
          </span>
        </button>
      </nav>
    </main>
  )
}
