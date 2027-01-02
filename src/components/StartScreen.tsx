import { useEffect, useId, useState, type ComponentType } from 'react'
import {
  ChevronDown,
  CircleDot,
  Crown,
  Disc,
  GraduationCap,
  Grid3X3,
  HelpCircle,
  Lock,
  LogIn,
  Play,
  Plus,
  Settings,
  Swords,
  Trash2,
  Trophy,
  WifiOff,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { TavernDialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { LeaderboardPanel } from './LeaderboardPanel'
import { InstallBanner } from './InstallBanner'
import type { RecentRoomEntry } from '../hooks/useMultiplayerGame'
import type { DifficultyPreset } from './SettingsDrawer'

export type HubGameId = 'chess' | 'reversi' | 'connect4' | 'checkers'
export type SoloMatchKind = 'ranked' | 'practice'
export type TabletopDifficulty = 'easy' | 'medium' | 'hard'

interface StartScreenProps {
  selectedGame: HubGameId
  onSelectGame: (game: HubGameId) => void
  hasActiveChessGame: boolean
  isEngineReady: boolean
  networkOnline: boolean
  isBackendConfigured: boolean
  difficulties: DifficultyPreset[]
  chessDifficultyId: string
  onChessDifficultyChange: (id: string) => void
  tabletopDifficulty: TabletopDifficulty
  onTabletopDifficultyChange: (diff: TabletopDifficulty) => void
  soloMatchKind: SoloMatchKind
  onSoloMatchKindChange: (kind: SoloMatchKind) => void
  isSignedIn: boolean
  userEmail: string | null
  displayName: string
  onDisplayNameChange: (name: string) => void
  initialRoomCode: string
  pendingRoomCode: string
  onDismissPendingRoom: () => void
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
  onSignInOAuth: (provider: 'google' | 'apple') => Promise<boolean>
  onClearAuthError: () => void
  onOpenProfile: () => void
  onStartNewChess: () => void
  onResumeChess: () => void
  onLaunchTabletopGame: (
    game: Exclude<HubGameId, 'chess'>,
    options: {
      difficulty: TabletopDifficulty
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

interface GameMeta {
  id: HubGameId
  name: string
  Icon: ComponentType<{ className?: string }>
  subtitle: string
}

const GAMES: GameMeta[] = [
  {
    id: 'chess',
    name: 'Chess',
    Icon: Crown,
    subtitle: 'Stockfish · AI Coach · Online PvP',
  },
  {
    id: 'reversi',
    name: 'Reversi',
    Icon: CircleDot,
    subtitle: 'Othello · Corner-weight AI · Online PvP',
  },
  {
    id: 'connect4',
    name: 'Connect 4',
    Icon: Grid3X3,
    subtitle: '7×6 Drop Rack · Minimax AI · Online PvP',
  },
  {
    id: 'checkers',
    name: 'Checkers',
    Icon: Disc,
    subtitle: 'American Draughts · Jumps & Kings',
  },
]

export function StartScreen({
  selectedGame,
  onSelectGame,
  hasActiveChessGame,
  isEngineReady,
  networkOnline,
  isBackendConfigured,
  difficulties,
  chessDifficultyId,
  onChessDifficultyChange,
  tabletopDifficulty,
  onTabletopDifficultyChange,
  soloMatchKind,
  onSoloMatchKindChange,
  isSignedIn,
  userEmail,
  displayName,
  onDisplayNameChange,
  initialRoomCode,
  pendingRoomCode,
  onDismissPendingRoom,
  isAuthenticating,
  isMultiplayerBusy,
  isSearchingMatch,
  authError,
  multiplayerError,
  onSignInEmail,
  onSignUpEmail,
  onSignInOAuth,
  onClearAuthError,
  onOpenProfile,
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
    initialRoomCode || pendingRoomCode ? 'pvp' : 'play',
  )
  const [authModalOpen, setAuthModalOpen] = useState(() =>
    Boolean(pendingRoomCode && networkOnline && isBackendConfigured && !isSignedIn),
  )
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [roomCode, setRoomCode] = useState(initialRoomCode)
  const authTitleId = useId()

  const canGoOnline = networkOnline && isBackendConfigured
  const isOnlineActive = canGoOnline && isSignedIn
  const actionDisabled = !isOnlineActive || isAuthenticating || isMultiplayerBusy

  const activeGameMeta =
    GAMES.find((g) => g.id === selectedGame) ?? GAMES[0]
  const ActiveGameIcon = activeGameMeta.Icon
  const hasSavedCurrentTabletop =
    selectedGame !== 'chess' && hasSavedTabletopGame[selectedGame]

  // Automatically close the sign-in modal as soon as authentication succeeds (including OAuth)
  useEffect(() => {
    if (isSignedIn && authModalOpen) {
      setAuthModalOpen(false)
      setPassword('')
    }
  }, [isSignedIn, authModalOpen])

  const openAuthModal = () => {
    onClearAuthError()
    setAuthModalOpen(true)
  }

  const handleOAuthSignIn = async (provider: 'google' | 'apple') => {
    const ok = await onSignInOAuth(provider)
    if (ok) {
      setPassword('')
      setAuthModalOpen(false)
    }
  }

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
            <button
              type="button"
              className="hub-account-chip hub-account-btn"
              onClick={onOpenProfile}
              aria-label="Open tavern profile"
              title={userEmail ? `Profile (${userEmail})` : 'Open profile'}
            >
              <span
                className="hub-status-dot hub-status-online"
                aria-hidden="true"
              />
              <span className="hub-account-name">
                {displayName || 'Player'}
              </span>
              <ChevronDown
                className="h-3.5 w-3.5 text-muted-foreground"
                aria-hidden="true"
              />
            </button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={!canGoOnline}
              onClick={openAuthModal}
            >
              {canGoOnline ? (
                <>
                  <LogIn className="h-3.5 w-3.5 text-primary" />
                  Sign In
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-muted-foreground" />
                  Offline
                </>
              )}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            title="Settings"
          >
            <Settings className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <InstallBanner
        canPromptInstall={canPromptInstall}
        showIosHint={showIosHint}
        dismissed={installDismissed}
        onInstall={onPromptInstall}
        onDismiss={onDismissInstall}
      />

      {/* Responsive Hub Layout: stacked on mobile, sidebar + stage on iPad/laptop */}
      <div className="hub-layout">
        {/* 4-Game Selector (4-up bar on mobile, vertical rail on iPad/laptop) */}
        <section
          className="hub-game-tabs"
          role="tablist"
          aria-label="Choose a game"
        >
          {GAMES.map((game) => {
            const GameIcon = game.Icon
            const isSelected = selectedGame === game.id
            return (
              <button
                key={game.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`hub-game-tab ${isSelected ? 'hub-game-tab-active' : ''}`}
                onClick={() => onSelectGame(game.id)}
              >
                <GameIcon
                  className={`hub-game-tab-svg ${isSelected ? 'text-primary' : 'text-muted-foreground'}`}
                  aria-hidden="true"
                />
                <span className="hub-game-tab-copy">
                  <span className="hub-game-tab-name">{game.name}</span>
                  <span className="hub-game-tab-sub">{game.subtitle}</span>
                </span>
              </button>
            )
          })}
        </section>

        {/* Single Focused Action Card for the Selected Game */}
      <section
        className="hub-focus-card"
        aria-label={`${activeGameMeta.name} lobby`}
      >
        <div className="hub-card-header">
          <div>
            <h2 className="flex items-center gap-2">
              <ActiveGameIcon
                className="h-5 w-5 text-primary shrink-0"
                aria-hidden="true"
              />
              {activeGameMeta.name}
            </h2>
            <p className="panel-meta">{activeGameMeta.subtitle}</p>
          </div>
          <div className="hub-card-header-right">
            {selectedGame === 'chess' && !isEngineReady && (
              <Badge variant="warning">Loading...</Badge>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onOpenTutorial(selectedGame)}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              Rules
            </Button>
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
            {!isOnlineActive && (
              <Lock className="h-3 w-3 opacity-70" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={hubTab === 'leaderboard'}
            className={`hub-subtab ${hubTab === 'leaderboard' ? 'hub-subtab-active' : ''}`}
            onClick={() => setHubTab('leaderboard')}
          >
            Leaderboard
            {!isOnlineActive && (
              <Lock className="h-3 w-3 opacity-70" aria-hidden="true" />
            )}
          </button>
        </div>

        {hubTab === 'play' && (
          <div className="hub-card-body">
            {/* Match Kind (Practice vs Ranked) */}
            <div className="hub-control-group">
              <span className="hub-control-label">Match Rules</span>
              {isOnlineActive ? (
                <>
                  <div className="hub-segmented">
                    <button
                      type="button"
                      className={`hub-seg-btn ${soloMatchKind === 'practice' ? 'hub-seg-active' : ''}`}
                      onClick={() => onSoloMatchKindChange('practice')}
                    >
                      <GraduationCap
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      Practice
                    </button>
                    <button
                      type="button"
                      className={`hub-seg-btn ${soloMatchKind === 'ranked' ? 'hub-seg-active' : ''}`}
                      onClick={() => onSoloMatchKindChange('ranked')}
                    >
                      <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                      Ranked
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
                    <strong>Offline Practice</strong> — Undo &amp; Coach
                    enabled.
                  </span>
                  {canGoOnline && (
                    <Button
                      variant="link"
                      size="xs"
                      className="h-auto p-0"
                      onClick={openAuthModal}
                    >
                      Sign in for Ranked
                    </Button>
                  )}
                </div>
              )}
            </div>

            {/* Difficulty Picker */}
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

            {/* Launch Buttons */}
            <div className="hub-launch-actions">
              {selectedGame === 'chess' ? (
                <>
                  {hasActiveChessGame && (
                    <Button className="flex-1" onClick={onResumeChess}>
                      <Play className="h-4 w-4" />
                      Resume Chess
                    </Button>
                  )}
                  <Button
                    variant={hasActiveChessGame ? 'secondary' : 'default'}
                    className="flex-1"
                    onClick={onStartNewChess}
                  >
                    New Chess Game
                  </Button>
                </>
              ) : (
                <>
                  {hasSavedCurrentTabletop && (
                    <Button
                      className="flex-1"
                      onClick={() =>
                        onLaunchTabletopGame(selectedGame, {
                          difficulty: tabletopDifficulty,
                          matchKind: isOnlineActive
                            ? soloMatchKind
                            : 'practice',
                          startNew: false,
                        })
                      }
                    >
                      <Play className="h-4 w-4" />
                      Resume {activeGameMeta.name}
                    </Button>
                  )}
                  <Button
                    variant={hasSavedCurrentTabletop ? 'secondary' : 'default'}
                    className="flex-1"
                    onClick={() =>
                      onLaunchTabletopGame(selectedGame, {
                        difficulty: tabletopDifficulty,
                        matchKind: isOnlineActive ? soloMatchKind : 'practice',
                        startNew: true,
                      })
                    }
                  >
                    New {activeGameMeta.name} Game
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        {hubTab === 'pvp' && (
          <div className="hub-card-body">
            {!isOnlineActive ? (
              <div className="hub-gate-box">
                {pendingRoomCode ? (
                  <>
                    <Badge variant="default">
                      Room Invite · {pendingRoomCode}
                    </Badge>
                    <p>
                      {canGoOnline
                        ? `You've been invited to Room ${pendingRoomCode}. Sign in or create a free account and we'll take you straight to the table.`
                        : `You've been invited to Room ${pendingRoomCode}, but you're currently offline. Reconnect and sign in to join.`}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {canGoOnline && (
                        <Button onClick={openAuthModal}>
                          <LogIn className="h-4 w-4" />
                          Sign In / Create Account to Join
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={onDismissPendingRoom}
                      >
                        Dismiss Invite
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <p>
                      {canGoOnline
                        ? 'Sign in with your account to create rooms, invite friends with a QR code, or queue for Rated Quick Match.'
                        : 'You are currently offline. Reconnect to the internet and sign in to play online.'}
                    </p>
                    {canGoOnline && (
                      <Button onClick={openAuthModal}>
                        <LogIn className="h-4 w-4" />
                        Sign In / Create Account
                      </Button>
                    )}
                  </>
                )}
              </div>
            ) : (
              <>
                {multiplayerError && (
                  <div className="alert-error" role="alert">
                    {multiplayerError}
                  </div>
                )}

                <div className="find-game-actions">
                  <Button
                    disabled={actionDisabled || isSearchingMatch}
                    onClick={onCreateRoom}
                  >
                    <Plus className="h-4 w-4" />
                    Create {activeGameMeta.name} Room
                  </Button>

                  {isSearchingMatch ? (
                    <Button variant="destructive" onClick={onCancelQuickMatch}>
                      <X className="h-4 w-4" />
                      Searching... (Cancel)
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      disabled={actionDisabled}
                      onClick={onStartQuickMatch}
                    >
                      <Swords className="h-4 w-4 text-primary" />
                      Rated Quick Match
                    </Button>
                  )}
                </div>

                <div className="find-game-row">
                  <Input
                    type="text"
                    placeholder="Room code (e.g. K7M9P2)"
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    maxLength={8}
                    aria-label="Room code"
                  />
                  <Button
                    variant="secondary"
                    disabled={actionDisabled || !roomCode.trim()}
                    onClick={() => onJoinRoom(roomCode.trim())}
                  >
                    Join Room
                  </Button>
                </div>

                {recentRooms.length > 0 && (
                  <div className="recent-rooms">
                    <div className="recent-rooms-header">
                      <span>My &amp; Recent Rooms</span>
                      <Badge variant="outline">{recentRooms.length}</Badge>
                    </div>
                    <ul className="recent-rooms-list">
                      {recentRooms.map((room) => {
                        const statusLabel =
                          room.status === 'waiting'
                            ? 'Waiting'
                            : room.status === 'active'
                              ? 'In Progress'
                              : 'Finished'
                        const roomGameMeta =
                          GAMES.find((g) => g.id === room.gameType) ?? GAMES[0]
                        const RoomIcon = roomGameMeta.Icon
                        return (
                          <li key={room.gameId} className="recent-room-item">
                            <div className="recent-room-info">
                              <div className="recent-room-top">
                                <strong className="recent-room-code flex items-center gap-1.5">
                                  <RoomIcon
                                    className="h-3.5 w-3.5 text-primary"
                                    aria-hidden="true"
                                  />
                                  {room.roomCode || 'Quick Match'}
                                </strong>
                                {room.createdByMe && (
                                  <Badge variant="default">Host</Badge>
                                )}
                                <Badge
                                  variant={
                                    room.status === 'active'
                                      ? 'success'
                                      : room.status === 'waiting'
                                        ? 'warning'
                                        : 'outline'
                                  }
                                >
                                  {statusLabel}
                                </Badge>
                              </div>
                              <span className="recent-room-players">
                                {roomGameMeta.name} · {room.whiteName} vs{' '}
                                {room.blackName || 'Open seat'}
                              </span>
                            </div>
                            <div className="recent-room-actions">
                              <Button
                                variant="secondary"
                                size="xs"
                                disabled={actionDisabled}
                                onClick={() => onReopenRoom(room)}
                              >
                                {room.status === 'completed'
                                  ? 'View'
                                  : 'Rejoin'}
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => onRemoveRecentRoom(room.gameId)}
                                aria-label="Remove saved room"
                                title="Remove"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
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
                  {canGoOnline
                    ? 'Sign in to view the global tavern standings and track your Ranked wins.'
                    : 'Leaderboards require an internet connection and a signed-in account.'}
                </p>
                {canGoOnline && (
                  <Button onClick={openAuthModal}>
                    <LogIn className="h-4 w-4" />
                    Sign In / Create Account
                  </Button>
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
      </div>

      {/* Sign In / Create Account Modal (native <dialog>) */}
      <TavernDialog
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        ariaLabelledBy={authTitleId}
        className="w-[calc(100%-2rem)] max-w-[400px]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1
              id={authTitleId}
              className="font-serif text-lg font-semibold text-foreground"
            >
              {pendingRoomCode
                ? `Join Room ${pendingRoomCode}`
                : authTab === 'signin'
                  ? 'Sign In'
                  : 'Create Account'}
            </h1>
            <p className="text-xs text-muted-foreground">
              {pendingRoomCode
                ? "Sign in or create a free account — you'll enter the game automatically."
                : 'Unlock Online PvP, Rated Quick Match & Leaderboards'}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setAuthModalOpen(false)}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="oauth-stack">
          <button
            type="button"
            className="btn btn-oauth btn-oauth-google"
            disabled={isAuthenticating}
            onClick={() => void handleOAuthSignIn('google')}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12S6.8 21.5 12 21.5c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12z"
              />
              <path
                fill="#34A853"
                d="M3.6 7.5l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 8.2 2.5 5 4.7 3.6 7.5z"
              />
              <path
                fill="#FBBC05"
                d="M12 21.5c2.6 0 4.8-.9 6.4-2.4l-3-2.5c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.5 3.2 4.8 5.5 8.8 5.5z"
              />
              <path
                fill="#4285F4"
                d="M21.1 14.2c.1-.4.1-.8.1-1.3 0-.5-.1-.9-.1-1.3H12v3.9h5.4c-.3 1.2-1 2.1-2 2.8l3 2.5c1.7-1.6 2.7-3.9 2.7-6.6z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          <button
            type="button"
            className="btn btn-oauth btn-oauth-apple"
            disabled={isAuthenticating}
            onClick={() => void handleOAuthSignIn('apple')}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
            </svg>
            <span>Continue with Apple</span>
          </button>
        </div>

        <div className="auth-divider" aria-hidden="true">
          <span>or use email</span>
        </div>

        <div className="hub-segmented">
          <button
            type="button"
            className={`hub-seg-btn ${authTab === 'signin' ? 'hub-seg-active' : ''}`}
            onClick={() => {
              setAuthTab('signin')
              onClearAuthError()
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`hub-seg-btn ${authTab === 'signup' ? 'hub-seg-active' : ''}`}
            onClick={() => {
              setAuthTab('signup')
              onClearAuthError()
            }}
          >
            Create Account
          </button>
        </div>

        {authError && (
          <div className="alert-error" role="alert">
            {authError}
          </div>
        )}

        <form className="auth-form" onSubmit={(e) => void handleAuthSubmit(e)}>
          {authTab === 'signup' && (
            <Input
              type="text"
              placeholder="Display name"
              value={displayName}
              onChange={(e) => onDisplayNameChange(e.target.value)}
              maxLength={24}
              required
            />
          )}
          <Input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
          <Input
            type="password"
            placeholder="Password (min 8 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            autoComplete={
              authTab === 'signin' ? 'current-password' : 'new-password'
            }
            required
          />
          <Button type="submit" disabled={isAuthenticating}>
            {isAuthenticating
              ? 'Please wait...'
              : authTab === 'signin'
                ? 'Sign In'
                : 'Create Account'}
          </Button>
        </form>
      </TavernDialog>
    </main>
  )
}
