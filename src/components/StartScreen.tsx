import { useState } from 'react'
import { LeaderboardPanel } from './LeaderboardPanel'
import { InstallBanner } from './InstallBanner'
import type { RecentRoomEntry } from '../hooks/useMultiplayerGame'

export type HubGameId = 'chess' | 'reversi' | 'connect4' | 'checkers'

interface StartScreenProps {
  selectedGame: HubGameId
  onSelectGame: (game: HubGameId) => void
  onLaunchTabletopGame: (game: Exclude<HubGameId, 'chess'>) => void
  hasActiveGame: boolean
  isEngineReady: boolean
  networkOnline: boolean
  connectionMode: 'online' | 'offline'
  onConnectionModeChange: (mode: 'online' | 'offline') => void
  isAppwriteConfigured: boolean
  difficultyLabel: string
  coachModeLabel: string
  voiceLoaded: boolean
  isSignedIn: boolean
  isAnonymous: boolean
  userEmail: string | null
  displayName: string
  onDisplayNameChange: (name: string) => void
  initialRoomCode: string
  isAuthenticating: boolean
  isMultiplayerBusy: boolean
  isSearchingMatch: boolean
  authError: string | null
  multiplayerError: string | null
  onSignInEmail: (email: string, password: string) => Promise<void>
  onSignUpEmail: (email: string, password: string, name: string) => Promise<void>
  onSignOut: () => Promise<void>
  onNewGame: () => void
  onResumeGame: () => void
  onOpenSettings: () => void
  onOpenTutorial: (game: HubGameId) => void
  onCreateRoom: () => void
  onJoinRoom: (code: string) => void
  recentRooms: RecentRoomEntry[]
  onReopenRoom: (entry: RecentRoomEntry) => void
  onRemoveRecentRoom: (gameId: string) => void
  onStartQuickMatch: () => void
  onCancelQuickMatch: () => void
  canPromptInstall: boolean
  showIosHint: boolean
  installDismissed: boolean
  onPromptInstall: () => void
  onDismissInstall: () => void
}

export function StartScreen({
  selectedGame,
  onSelectGame,
  onLaunchTabletopGame,
  hasActiveGame,
  isEngineReady,
  networkOnline,
  connectionMode,
  onConnectionModeChange,
  isAppwriteConfigured,
  difficultyLabel,
  coachModeLabel,
  voiceLoaded,
  isSignedIn,
  isAnonymous,
  userEmail,
  displayName,
  onDisplayNameChange,
  initialRoomCode,
  isAuthenticating,
  isMultiplayerBusy,
  isSearchingMatch,
  authError,
  multiplayerError,
  onSignInEmail,
  onSignUpEmail,
  onSignOut,
  onNewGame,
  onResumeGame,
  onOpenSettings,
  onOpenTutorial,
  onCreateRoom,
  onJoinRoom,
  recentRooms,
  onReopenRoom,
  onRemoveRecentRoom,
  onStartQuickMatch,
  onCancelQuickMatch,
  canPromptInstall,
  showIosHint,
  installDismissed,
  onPromptInstall,
  onDismissInstall,
}: StartScreenProps) {
  const [showFindGame, setShowFindGame] = useState(Boolean(initialRoomCode))
  const [showAuthForm, setShowAuthForm] = useState(false)
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [roomCode, setRoomCode] = useState(initialRoomCode)
  const [showLeaderboard, setShowLeaderboard] = useState(false)

  const effectiveOnline =
    networkOnline && connectionMode === 'online' && isAppwriteConfigured
  const actionDisabled =
    !effectiveOnline || isAuthenticating || isMultiplayerBusy

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) return
    if (authTab === 'signin') {
      await onSignInEmail(email, password)
    } else {
      await onSignUpEmail(email, password, displayName)
    }
    setPassword('')
  }

  return (
    <main className="start-screen">
      <div className="start-hero">
        <img
          src={`${import.meta.env.BASE_URL}favicon.svg`}
          alt=""
          width={72}
          height={72}
          className="start-logo"
        />
        <h1>Scales &amp; Squares</h1>
        <p className="brand-byline">by Dragontek Software</p>
        <p className="start-tagline">
          Old English pub tabletop — play offline against the House, pass &amp;
          play, or challenge friends online.
        </p>

        <div className="mode-switcher" role="group" aria-label="Connection mode">
          <button
            type="button"
            className={`mode-btn ${connectionMode === 'online' && networkOnline ? 'mode-btn-active' : ''}`}
            disabled={!networkOnline}
            onClick={() => onConnectionModeChange('online')}
          >
            Online Mode
          </button>
          <button
            type="button"
            className={`mode-btn ${connectionMode === 'offline' || !networkOnline ? 'mode-btn-active' : ''}`}
            onClick={() => onConnectionModeChange('offline')}
          >
            Offline Mode
          </button>
        </div>

        <div className="start-badges">
          <span className={`pill ${isEngineReady ? 'pill-ok' : 'pill-warn'}`}>
            {isEngineReady ? 'Stockfish Ready' : 'Loading Engine...'}
          </span>
          {effectiveOnline ? (
            isSignedIn ? (
              <span className="pill pill-ok">
                {displayName || 'Player'}
                {isAnonymous ? ' (Guest)' : ''}
              </span>
            ) : (
              <button
                type="button"
                className="pill pill-interactive"
                onClick={() => setShowAuthForm((prev) => !prev)}
              >
                Sign In for Leaderboards
              </button>
            )
          ) : (
            <span className="pill pill-offline">
              {networkOnline ? 'Offline-Only Mode' : 'No Network'}
            </span>
          )}
        </div>
      </div>

      <InstallBanner
        canPromptInstall={canPromptInstall}
        showIosHint={showIosHint}
        dismissed={installDismissed}
        onInstall={onPromptInstall}
        onDismiss={onDismissInstall}
      />

      {effectiveOnline && (showAuthForm || isSignedIn) && (
        <section className="account-card" aria-label="Account">
          {isSignedIn && !isAnonymous ? (
            <div className="account-signed-in">
              <div>
                <strong>{displayName || 'Player'}</strong>
                <span className="panel-meta">{userEmail}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void onSignOut()}
                disabled={isAuthenticating}
              >
                Sign Out
              </button>
            </div>
          ) : (
            <>
              <div className="account-header">
                <div className="leaderboard-tabs">
                  <button
                    type="button"
                    className={`tab-pill ${authTab === 'signin' ? 'tab-pill-active' : ''}`}
                    onClick={() => setAuthTab('signin')}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    className={`tab-pill ${authTab === 'signup' ? 'tab-pill-active' : ''}`}
                    onClick={() => setAuthTab('signup')}
                  >
                    Create Account
                  </button>
                </div>
                {isSignedIn && isAnonymous && (
                  <span className="panel-meta">Guest session</span>
                )}
              </div>

              {authError && (
                <div className="alert-error" role="alert">
                  {authError}
                </div>
              )}

              <form className="auth-form" onSubmit={(e) => void handleAuthSubmit(e)}>
                {authTab === 'signup' && (
                  <input
                    type="text"
                    className="room-code-input"
                    placeholder="Display name"
                    value={displayName}
                    onChange={(e) => onDisplayNameChange(e.target.value)}
                    maxLength={24}
                    required
                  />
                )}
                <input
                  type="email"
                  className="room-code-input"
                  placeholder="Email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
                <input
                  type="password"
                  className="room-code-input"
                  placeholder="Password (min 8 chars)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  autoComplete={
                    authTab === 'signin' ? 'current-password' : 'new-password'
                  }
                  required
                />
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={isAuthenticating}
                >
                  {isAuthenticating
                    ? 'Please wait...'
                    : authTab === 'signin'
                      ? 'Sign In'
                      : 'Create Account'}
                </button>
              </form>
            </>
          )}
        </section>
      )}

      <section className="hub-game-grid" aria-label="Choose a tabletop game">
        {(
          [
            {
              id: 'chess',
              name: 'Chess',
              icon: '♞',
              desc: 'Stockfish WASM · AI Coach · Online PvP',
            },
            {
              id: 'reversi',
              name: 'Reversi',
              icon: '◉',
              desc: 'Othello · Corner-weight AI · 2P',
            },
            {
              id: 'connect4',
              name: 'Connect Four',
              icon: '⬣',
              desc: '7×6 Drop Rack · Minimax AI · 2P',
            },
            {
              id: 'checkers',
              name: 'Checkers',
              icon: '♛',
              desc: 'American Draughts · Jumps & Kings',
            },
          ] as const
        ).map((game) => (
          <button
            key={game.id}
            type="button"
            className={`hub-game-card ${selectedGame === game.id ? 'hub-game-card-active' : ''}`}
            onClick={() => onSelectGame(game.id)}
          >
            <span className="hub-game-icon" aria-hidden="true">
              {game.icon}
            </span>
            <span className="hub-game-name">{game.name}</span>
            <span className="hub-game-desc">{game.desc}</span>
          </button>
        ))}
      </section>

      <nav className="start-menu" aria-label="Main menu">
        {selectedGame === 'chess' ? (
          <>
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
                  <span className="menu-card-title">Resume Chess</span>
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
                <span className="menu-card-title">New Chess Game</span>
                <span className="menu-card-desc">
                  vs. Stockfish ({difficultyLabel}) ·{' '}
                  {effectiveOnline && isSignedIn
                    ? 'Syncs W/L to Leaderboard'
                    : 'Works offline'}
                </span>
              </span>
            </button>
          </>
        ) : (
          <button
            type="button"
            className="menu-card menu-card-primary"
            onClick={() => onLaunchTabletopGame(selectedGame)}
          >
            <span className="menu-card-icon" aria-hidden="true">
              {selectedGame === 'reversi'
                ? '◉'
                : selectedGame === 'connect4'
                  ? '⬣'
                  : '♛'}
            </span>
            <span className="menu-card-body">
              <span className="menu-card-title">
                Play{' '}
                {selectedGame === 'reversi'
                  ? 'Reversi (Othello)'
                  : selectedGame === 'connect4'
                    ? 'Connect Four'
                    : 'Checkers'}
              </span>
              <span className="menu-card-desc">
                Offline AI (Easy / Medium / Hard) &amp; Local Pass-and-Play
              </span>
            </span>
          </button>
        )}

        <button
          type="button"
          className="menu-card"
          onClick={() => onOpenTutorial(selectedGame)}
        >
          <span className="menu-card-icon" aria-hidden="true">
            ?
          </span>
          <span className="menu-card-body">
            <span className="menu-card-title">
              How to Play{' '}
              {selectedGame === 'chess'
                ? 'Chess'
                : selectedGame === 'reversi'
                  ? 'Reversi'
                  : selectedGame === 'connect4'
                    ? 'Connect Four'
                    : 'Checkers'}
            </span>
            <span className="menu-card-desc">
              Quick rules, pub strategy tips &amp; Kokoro UK voice readout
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
              Find Game &amp; Leaderboards
              {!effectiveOnline && (
                <span className="coming-soon-tag">Online Only</span>
              )}
            </span>
            <span className="menu-card-desc">
              Room codes, Elo/W-L matchmaking &amp; difficulty leaderboards
            </span>
          </span>
        </button>

        {showFindGame && (
          <section className="find-game-preview" aria-label="Online multiplayer">
            {!effectiveOnline && (
              <p className="find-game-note">
                Switch to <strong>Online Mode</strong> (with an active
                connection) to join PvP rooms, queue for Quick Match, or browse
                leaderboards.
              </p>
            )}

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

            {recentRooms.length > 0 && (
              <div className="recent-rooms">
                <div className="recent-rooms-header">
                  <span>My &amp; Recent Rooms</span>
                  <span className="panel-meta">{recentRooms.length}</span>
                </div>
                <ul className="recent-rooms-list">
                  {recentRooms.map((room) => {
                    const statusLabel =
                      room.status === 'waiting'
                        ? 'Waiting'
                        : room.status === 'active'
                          ? 'In Progress'
                          : 'Finished'
                    return (
                      <li key={room.gameId} className="recent-room-item">
                        <div className="recent-room-info">
                          <div className="recent-room-top">
                            <strong className="recent-room-code">
                              {room.roomCode || 'Quick Match'}
                            </strong>
                            {room.createdByMe && (
                              <span className="recent-room-tag">Host</span>
                            )}
                            <span
                              className={`recent-room-status recent-room-status-${room.status}`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          <span className="recent-room-players">
                            {room.whiteName} vs{' '}
                            {room.blackName || 'Open seat'}
                          </span>
                        </div>
                        <div className="recent-room-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={actionDisabled}
                            onClick={() => onReopenRoom(room)}
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm recent-room-remove"
                            onClick={() => onRemoveRecentRoom(room.gameId)}
                            aria-label={`Remove room ${room.roomCode || room.gameId}`}
                            title="Remove from list"
                          >
                            ×
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={!effectiveOnline}
              onClick={() => setShowLeaderboard((prev) => !prev)}
            >
              {showLeaderboard ? 'Hide Leaderboards' : '🏆 View Leaderboards'}
            </button>

            {showLeaderboard && <LeaderboardPanel enabled={effectiveOnline} />}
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
              {difficultyLabel} · Coach: {coachModeLabel} · Voice (
              {voiceLoaded ? 'On' : 'Off'})
            </span>
          </span>
        </button>
      </nav>
    </main>
  )
}
