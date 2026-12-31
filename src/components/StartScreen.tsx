import { useState } from 'react'

interface StartScreenProps {
  hasActiveGame: boolean
  isEngineReady: boolean
  isOnline: boolean
  difficultyLabel: string
  coachLoaded: boolean
  voiceLoaded: boolean
  onNewGame: () => void
  onResumeGame: () => void
  onOpenSettings: () => void
}

export function StartScreen({
  hasActiveGame,
  isEngineReady,
  isOnline,
  difficultyLabel,
  coachLoaded,
  voiceLoaded,
  onNewGame,
  onResumeGame,
  onOpenSettings,
}: StartScreenProps) {
  const [showFindGame, setShowFindGame] = useState(false)
  const [roomCode, setRoomCode] = useState('')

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
          Play offline against Stockfish or train with an on-device AI Coach.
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
              Find Game <span className="coming-soon-tag">Coming Soon</span>
            </span>
            <span className="menu-card-desc">
              Room codes, W/L matchmaking &amp; leaderboards
            </span>
          </span>
        </button>

        {showFindGame && (
          <section className="find-game-preview" aria-label="Multiplayer preview">
            <div className="find-game-row">
              <input
                type="text"
                className="room-code-input"
                placeholder="Enter room code (e.g. KNIGHT-42)"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                maxLength={12}
                aria-label="Room code"
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled
                title="Multiplayer backend coming in Phase 2"
              >
                Join Room
              </button>
            </div>
            <div className="find-game-actions">
              <button type="button" className="btn btn-secondary" disabled>
                Quick Match (W/L Ranked)
              </button>
              <button type="button" className="btn btn-secondary" disabled>
                Leaderboards
              </button>
            </div>
            <p className="find-game-note">
              Online multiplayer (direct room codes, ranked matchmaking, and
              leaderboards) is planned for the next phase.
            </p>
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
