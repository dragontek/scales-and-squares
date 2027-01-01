import { useState } from 'react'
import { LeaderboardPanel } from './LeaderboardPanel'
import { InstallBanner } from './InstallBanner'
import type { RecentRoomEntry } from '../hooks/useMultiplayerGame'
import type { DifficultyPreset } from './SettingsDrawer'

export type HubGameId = 'chess' | 'reversi' | 'connect4' | 'checkers'
export type SoloMatchKind = 'ranked' | 'practice'
export type TabletopDifficulty = 'easy' | 'medium' | 'hard'
export type TabletopPlayMode = 'ai' | 'local'

interface StartScreenProps {
  selectedGame: HubGameId
  onSelectGame: (game: HubGameId) => void
  hasActiveChessGame: boolean
  isEngineReady: boolean
  networkOnline: boolean
  isAppwriteConfigured: boolean
  difficulties: DifficultyPreset[]
  chessDifficultyId: string
  onChessDifficultyChange: (id: string) => void
  tabletopDifficulty: TabletopDifficulty
  onTabletopDifficultyChange: (diff: TabletopDifficulty) => void
  tabletopPlayMode: TabletopPlayMode
  onTabletopPlayModeChange: (mode: TabletopPlayMode) => void
  soloMatchKind: SoloMatchKind
  onSoloMatchKindChange: (kind: SoloMatchKind) => void
  isSignedIn: boolean
  userEmail: string | null
  displayName: string
  onDisplayNameChange: (name: string) => void
  initialRoomCode: string
  isAuthenticating: boolean
  isMultiplayerBusy: boolean
  isSearchingMatch: boolean
  authError: string | null
  multiplayerError: string | null
  onSignInEmail: (email: string, password: string) => Promise<boolean>
  onSignUpEmail: (
    email: string,
    password: string,
    name: string,
  ) => Promise<boolean>
  onSignOut: () => Promise<void>
  onStartNewChess: () => void
  onResumeChess: () => void
  onLaunchTabletopGame: (
    game: Exclude<HubGameId, 'chess'>,
    options: {
      difficulty: TabletopDifficulty
      playMode: TabletopPlayMode
      matchKind: SoloMatchKind
      startNew: boolean
    },
  ) => void
  hasSavedTabletopGame: Record<Exclude<HubGameId, 'chess'>, boolean>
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

const GAMES: { id: HubGameId; name: string; icon: string; subtitle: string }[] = [
  {
    id: 'chess',
    name: 'Chess',
    icon: '♞',
    subtitle: 'Stockfish · AI Coach · Online PvP',
  },
  {
    id: 'reversi',
    name: 'Reversi',
    icon: '◉',
    subtitle: 'Othello · Corner-weight AI · 2P',
  },
  {
    id: 'connect4',
    name: 'Connect 4',
    icon: '⬣',
    subtitle: '7×6 Drop Rack · Minimax AI · 2P',
  },
  {
    id: 'checkers',
    name: 'Checkers',
    icon: '♛',
    subtitle: 'American Draughts · Jumps & Kings',
  },
]

export function StartScreen({
  selectedGame,
  onSelectGame,
  hasActiveChessGame,
  isEngineReady,
  networkOnline,
  isAppwriteConfigured,
  difficulties,
  chessDifficultyId,
  onChessDifficultyChange,
  tabletopDifficulty,
  onTabletopDifficultyChange,
  tabletopPlayMode,
  onTabletopPlayModeChange,
  soloMatchKind,
  onSoloMatchKindChange,
  isSignedIn,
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
  onStartNewChess,
  onResumeChess,
  onLaunchTabletopGame,
  hasSavedTabletopGame,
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
  const [hubTab, setHubTab] = useState<'play' | 'pvp' | 'leaderboard'>(() =>
    initialRoomCode ? 'pvp' : 'play',
  )
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [roomCode, setRoomCode] = useState(initialRoomCode)

  const canGoOnline = networkOnline && isAppwriteConfigured
  const isOnlineActive = canGoOnline && isSignedIn
  const actionDisabled = !isOnlineActive || isAuthenticating || isMultiplayerBusy

  const activeGameMeta =
    GAMES.find((g) => g.id === selectedGame) ?? GAMES[0]
  const hasSavedCurrentTabletop =
    selectedGame !== 'chess' && hasSavedTabletopGame[selectedGame]

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) return
    const ok =
      authTab === 'signin'
        ? await onSignInEmail(email, password)
        : await onSignUpEmail(email, password, displayName)
    if (ok) {
      setPassword('')
      setAuthModalOpen(false)
    }
  }

  return (
    <main className="start-screen hub-screen">
      {/* Compact Tavern Top Bar */}
      <header className="hub-topbar">
        <div className="hub-brand">
          <img
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt=""
            width={40}
            height={40}
            className="hub-logo"
          />
          <div className="hub-brand-text">
            <h1>Scales &amp; Squares</h1>
            <span className="hub-byline">by Dragontek Software</span>
          </div>
        </div>

        <div className="hub-topbar-actions">
          {isOnlineActive ? (
            <div className="hub-account-chip">
              <span className="hub-status-dot hub-status-online" aria-hidden="true" />
              <span className="hub-account-name" title={userEmail ?? undefined}>
                {displayName || 'Player'}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => void onSignOut()}
                disabled={isAuthenticating}
              >
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-secondary btn-sm hub-signin-btn"
              disabled={!canGoOnline}
              onClick={() => setAuthModalOpen(true)}
            >
              <span className="hub-status-dot hub-status-offline" aria-hidden="true" />
              {canGoOnline ? 'Offline · Sign In' : 'Offline'}
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            title="Settings"
          >
            ⚙
          </button>
        </div>
      </header>

      <InstallBanner
        canPromptInstall={canPromptInstall}
        showIosHint={showIosHint}
        dismissed={installDismissed}
        onInstall={onPromptInstall}
        onDismiss={onDismissInstall}
      />

      {/* Compact 4-Game Tab Bar */}
      <section className="hub-game-tabs" role="tablist" aria-label="Choose a game">
        {GAMES.map((game) => (
          <button
            key={game.id}
            type="button"
            role="tab"
            aria-selected={selectedGame === game.id}
            className={`hub-game-tab ${selectedGame === game.id ? 'hub-game-tab-active' : ''}`}
            onClick={() => onSelectGame(game.id)}
          >
            <span className="hub-game-tab-icon" aria-hidden="true">
              {game.icon}
            </span>
            <span className="hub-game-tab-name">{game.name}</span>
          </button>
        ))}
      </section>

      {/* Single Focused Action Card for the Selected Game */}
      <section className="hub-focus-card" aria-label={`${activeGameMeta.name} lobby`}>
        <div className="hub-card-header">
          <div>
            <h2>
              <span aria-hidden="true">{activeGameMeta.icon}</span>{' '}
              {activeGameMeta.name}
            </h2>
            <p className="panel-meta">{activeGameMeta.subtitle}</p>
          </div>
          <div className="hub-card-header-right">
            {selectedGame === 'chess' && (
              <span className={`pill ${isEngineReady ? 'pill-ok' : 'pill-warn'}`}>
                {isEngineReady ? 'Stockfish Ready' : 'Loading...'}
              </span>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onOpenTutorial(selectedGame)}
            >
              ? Rules
            </button>
          </div>
        </div>

        <div className="hub-subtabs" role="tablist" aria-label="Game section">
          <button
            type="button"
            role="tab"
            aria-selected={hubTab === 'play'}
            className={`hub-subtab ${hubTab === 'play' ? 'hub-subtab-active' : ''}`}
            onClick={() => setHubTab('play')}
          >
            Play
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={hubTab === 'pvp'}
            className={`hub-subtab ${hubTab === 'pvp' ? 'hub-subtab-active' : ''}`}
            onClick={() => setHubTab('pvp')}
          >
            Online PvP
            {!isOnlineActive && <span className="hub-lock-icon" aria-hidden="true">🔒</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={hubTab === 'leaderboard'}
            className={`hub-subtab ${hubTab === 'leaderboard' ? 'hub-subtab-active' : ''}`}
            onClick={() => setHubTab('leaderboard')}
          >
            Leaderboard
            {!isOnlineActive && <span className="hub-lock-icon" aria-hidden="true">🔒</span>}
          </button>
        </div>

        {hubTab === 'play' && (
          <div className="hub-card-body">
            {/* Tabletop AI vs Local Pass-and-Play */}
            {selectedGame !== 'chess' && (
              <div className="hub-control-group">
                <span className="hub-control-label">Opponent</span>
                <div className="hub-segmented">
                  <button
                    type="button"
                    className={`hub-seg-btn ${tabletopPlayMode === 'ai' ? 'hub-seg-active' : ''}`}
                    onClick={() => onTabletopPlayModeChange('ai')}
                  >
                    vs. House AI
                  </button>
                  <button
                    type="button"
                    className={`hub-seg-btn ${tabletopPlayMode === 'local' ? 'hub-seg-active' : ''}`}
                    onClick={() => onTabletopPlayModeChange('local')}
                  >
                    Pass &amp; Play (2P)
                  </button>
                </div>
              </div>
            )}

            {/* Match Kind (Ranked vs Practice) when playing vs AI */}
            {(selectedGame === 'chess' || tabletopPlayMode === 'ai') && (
              <div className="hub-control-group">
                <span className="hub-control-label">Match Rules</span>
                {isOnlineActive ? (
                  <>
                    <div className="hub-segmented">
                      <button
                        type="button"
                        className={`hub-seg-btn ${soloMatchKind === 'ranked' ? 'hub-seg-active' : ''}`}
                        onClick={() => onSoloMatchKindChange('ranked')}
                      >
                        🏆 Ranked
                      </button>
                      <button
                        type="button"
                        className={`hub-seg-btn ${soloMatchKind === 'practice' ? 'hub-seg-active' : ''}`}
                        onClick={() => onSoloMatchKindChange('practice')}
                      >
                        🎓 Practice
                      </button>
                    </div>
                    <p className="hub-control-hint">
                      {soloMatchKind === 'ranked'
                        ? 'Tracks W/L on leaderboards · Undo & AI Coach disabled · Difficulty locked.'
                        : 'Unranked · Undo, AI Coach & UK voice enabled.'}
                    </p>
                  </>
                ) : (
                  <div className="hub-offline-note">
                    <span>
                      <strong>Offline Practice</strong> — Undo &amp; Coach enabled.
                    </span>
                    {canGoOnline && (
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => setAuthModalOpen(true)}
                      >
                        Sign in for Ranked
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Difficulty Picker (chosen BEFORE starting!) */}
            {(selectedGame === 'chess' || tabletopPlayMode === 'ai') && (
              <div className="hub-control-group">
                <span className="hub-control-label">Difficulty</span>
                {selectedGame === 'chess' ? (
                  <div className="hub-diff-grid">
                    {difficulties.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        className={`hub-diff-pill ${chessDifficultyId === d.id ? 'hub-diff-active' : ''}`}
                        onClick={() => onChessDifficultyChange(d.id)}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="hub-segmented">
                    {(['easy', 'medium', 'hard'] as const).map((diff) => (
                      <button
                        key={diff}
                        type="button"
                        className={`hub-seg-btn ${tabletopDifficulty === diff ? 'hub-seg-active' : ''}`}
                        onClick={() => onTabletopDifficultyChange(diff)}
                      >
                        {diff[0].toUpperCase() + diff.slice(1)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Launch Buttons */}
            <div className="hub-launch-actions">
              {selectedGame === 'chess' ? (
                <>
                  {hasActiveChessGame && (
                    <button
                      type="button"
                      className="btn btn-primary hub-launch-btn"
                      onClick={onResumeChess}
                    >
                      ▶ Resume Chess
                    </button>
                  )}
                  <button
                    type="button"
                    className={`btn ${hasActiveChessGame ? 'btn-secondary' : 'btn-primary'} hub-launch-btn`}
                    onClick={onStartNewChess}
                  >
                    New Chess Game
                  </button>
                </>
              ) : (
                <>
                  {hasSavedCurrentTabletop && (
                    <button
                      type="button"
                      className="btn btn-primary hub-launch-btn"
                      onClick={() =>
                        onLaunchTabletopGame(selectedGame, {
                          difficulty: tabletopDifficulty,
                          playMode: tabletopPlayMode,
                          matchKind: isOnlineActive ? soloMatchKind : 'practice',
                          startNew: false,
                        })
                      }
                    >
                      ▶ Resume {activeGameMeta.name}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`btn ${hasSavedCurrentTabletop ? 'btn-secondary' : 'btn-primary'} hub-launch-btn`}
                    onClick={() =>
                      onLaunchTabletopGame(selectedGame, {
                        difficulty: tabletopDifficulty,
                        playMode: tabletopPlayMode,
                        matchKind: isOnlineActive ? soloMatchKind : 'practice',
                        startNew: true,
                      })
                    }
                  >
                    New {activeGameMeta.name} Game
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {hubTab === 'pvp' && (
          <div className="hub-card-body">
            {!isOnlineActive ? (
              <div className="hub-gate-box">
                <p>
                  {canGoOnline
                    ? 'Sign in with your account to create rooms, invite friends with a QR code, or queue for Quick Match.'
                    : 'You are currently offline. Reconnect to the internet and sign in to play online.'}
                </p>
                {canGoOnline && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setAuthModalOpen(true)}
                  >
                    Sign In / Create Account
                  </button>
                )}
              </div>
            ) : selectedGame !== 'chess' ? (
              <div className="hub-gate-box">
                <p>
                  Online PvP rooms for <strong>{activeGameMeta.name}</strong> are
                  coming soon! You can play Ranked Solo or Pass-and-Play in the{' '}
                  <strong>Play</strong> tab right now.
                </p>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setHubTab('play')}
                >
                  Go to Play Tab
                </button>
              </div>
            ) : (
              <>
                {multiplayerError && (
                  <div className="alert-error" role="alert">
                    {multiplayerError}
                  </div>
                )}

                <div className="find-game-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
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
                      className="btn btn-secondary"
                      disabled={actionDisabled}
                      onClick={onStartQuickMatch}
                    >
                      Quick Match
                    </button>
                  )}
                </div>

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
              </>
            )}
          </div>
        )}

        {hubTab === 'leaderboard' && (
          <div className="hub-card-body">
            {!isOnlineActive ? (
              <div className="hub-gate-box">
                <p>
                  Sign in to view leaderboards and track your ranked wins &amp;
                  losses across every game and difficulty.
                </p>
                {canGoOnline && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setAuthModalOpen(true)}
                  >
                    Sign In / Create Account
                  </button>
                )}
              </div>
            ) : (
              <LeaderboardPanel
                enabled={isOnlineActive}
                selectedGame={selectedGame}
              />
            )}
          </div>
        )}
      </section>

      {/* Sign In / Create Account Modal */}
      {authModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAuthModalOpen(false)
          }}
        >
          <div className="modal-card auth-modal-card">
            <div className="modal-header">
              <h2 id="auth-modal-title">
                {authTab === 'signin' ? 'Sign In to Online Mode' : 'Create Account'}
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setAuthModalOpen(false)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <p className="panel-meta">
              Signing in unlocks Online PvP rooms, Quick Match, Leaderboards,
              and cross-device room history. Stay signed out anytime for Offline
              Mode.
            </p>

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

            {authError && (
              <div className="alert-error" role="alert">
                {authError}
              </div>
            )}

            <form
              className="auth-form"
              onSubmit={(e) => void handleAuthSubmit(e)}
            >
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
                className="btn btn-primary"
                disabled={isAuthenticating}
              >
                {isAuthenticating
                  ? 'Please wait...'
                  : authTab === 'signin'
                    ? 'Sign In'
                    : 'Create Account'}
              </button>
            </form>
          </div>
        </div>
      )}
    </main>
  )
}
