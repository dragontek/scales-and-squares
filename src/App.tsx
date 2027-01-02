import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Crown,
  Flag,
  QrCode,
  RotateCcw,
  Settings,
  Share2,
  Undo2,
  Volume2,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Chess, type Color, type Move, type Square } from 'chess.js'
import {
  Chessboard,
  type ChessboardOptions,
  type PieceDropHandlerArgs,
  type SquareHandlerArgs,
} from 'react-chessboard'
import { type EngineEvaluation, useStockfish } from './games/chess/useStockfish'
import { useLocalCoach } from './hooks/useLocalCoach'
import { useKokoroTTS } from './hooks/useKokoroTTS'
import { useAuth } from './hooks/useAuth'
import {
  type RecentRoomEntry,
  readSavedOnlineGame,
  useMultiplayerGame,
} from './hooks/useMultiplayerGame'
import { readStorage, removeStorage, writeStorage } from './lib/storage'
import {
  pullCloudSessionsIntoLocal,
  subscribeCloudSessions,
  syncSessionToCloud,
  type CloudGameKey,
} from './lib/cloudSessions'
import {
  isSoundEffectsEnabled,
  playSoundEffect,
  setSoundEffectsEnabled,
} from './lib/soundEffects'
import { useInstallPrompt } from './hooks/useInstallPrompt'
import { classicPieces } from './games/chess/pieces'
import { SplashScreen } from './components/SplashScreen'
import {
  type HubGameId,
  type SoloMatchKind,
  StartScreen,
  type TabletopDifficulty,
} from './components/StartScreen'
import { ShareRoomModal } from './components/ShareRoomModal'
import { HowToPlayModal } from './components/HowToPlayModal'
import { ProfileModal } from './components/ProfileModal'
import { ReversiBoard } from './games/reversi/Board'
import { Connect4Board } from './games/connect4/Board'
import { CheckersBoard } from './games/checkers/Board'
import {
  type DifficultyPreset,
  SettingsDrawer,
} from './components/SettingsDrawer'
import {
  buildMoveAnalysis,
  formatEvalLabel,
  type MoveQuality,
} from './games/chess/analysis'
import {
  type LeaderboardCategory,
  type OnlineGameRow,
  recordAiGameResult,
} from './lib/pocketbase'
import './App.css'

const DIFFICULTIES: DifficultyPreset[] = [
  { id: 'beginner', label: 'Beginner', skillLevel: 0, depth: 1, blunderRate: 0.55 },
  { id: 'casual', label: 'Casual', skillLevel: 0, depth: 2, blunderRate: 0.28 },
  { id: 'intermediate', label: 'Intermediate', skillLevel: 3, depth: 4, blunderRate: 0.1 },
  { id: 'advanced', label: 'Advanced', skillLevel: 10, depth: 9, blunderRate: 0 },
  { id: 'master', label: 'Master', skillLevel: 20, depth: 14, blunderRate: 0 },
]

function pickHumanSlipMove(game: Chess): string | null {
  const legal = game.moves({ verbose: true })
  if (legal.length === 0) return null
  const chosen = legal[Math.floor(Math.random() * legal.length)]
  return `${chosen.from}${chosen.to}${chosen.promotion ?? ''}`
}

const QUALITY_LABELS: Record<MoveQuality, string> = {
  best: 'Best',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
}

interface MovePair {
  moveNumber: number
  white: string
  black?: string
}

interface GameStatus {
  tone: 'neutral' | 'check' | 'win' | 'loss' | 'draw'
  text: string
  isGameOver: boolean
}

interface LegalTarget {
  square: string
  isCapture: boolean
}

interface GameSnapshot {
  fen: string
  turn: Color
  history: string[]
  lastMove: { from: string; to: string } | null
  kingInCheckSquare: Square | null
  inCheck: boolean
  isCheckmate: boolean
  isStalemate: boolean
  isInsufficientMaterial: boolean
  isThreefoldRepetition: boolean
  isDrawByFiftyMoves: boolean
  isDraw: boolean
}

const PENDING_ROOM_STORAGE_KEY = 'ss-pending-room-v1'

function getInitialRoomCode(): string {
  if (typeof window === 'undefined') return ''
  try {
    const params = new URLSearchParams(window.location.search)
    const fromUrl = (params.get('room') ?? '').trim().toUpperCase().slice(0, 8)
    if (fromUrl) {
      sessionStorage.setItem(PENDING_ROOM_STORAGE_KEY, fromUrl)
      return fromUrl
    }
    return (sessionStorage.getItem(PENDING_ROOM_STORAGE_KEY) ?? '')
      .trim()
      .toUpperCase()
      .slice(0, 8)
  } catch {
    return ''
  }
}

function clearPendingRoomStorage(): void {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.removeItem(PENDING_ROOM_STORAGE_KEY)
    const url = new URL(window.location.href)
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room')
      window.history.replaceState(
        window.history.state,
        '',
        url.pathname + url.search + url.hash,
      )
    }
  } catch {
    // Ignore storage/history errors
  }
}

function findKingSquare(game: Chess, color: Color): Square | null {
  const board = game.board()
  for (const row of board) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color === color) {
        return cell.square
      }
    }
  }
  return null
}

function createSnapshot(game: Chess): GameSnapshot {
  const verboseHistory = game.history({ verbose: true })
  const latest = verboseHistory[verboseHistory.length - 1]
  const inCheck = game.inCheck()
  const turn = game.turn()

  return {
    fen: game.fen(),
    turn,
    history: game.history(),
    lastMove: latest ? { from: latest.from, to: latest.to } : null,
    kingInCheckSquare: inCheck ? findKingSquare(game, turn) : null,
    inCheck,
    isCheckmate: game.isCheckmate(),
    isStalemate: game.isStalemate(),
    isInsufficientMaterial: game.isInsufficientMaterial(),
    isThreefoldRepetition: game.isThreefoldRepetition(),
    isDrawByFiftyMoves: game.isDrawByFiftyMoves(),
    isDraw: game.isDraw(),
  }
}

function getAiGameStatus(
  snapshot: GameSnapshot,
  isEngineThinking: boolean,
): GameStatus {
  if (snapshot.isCheckmate) {
    const playerWon = snapshot.turn === 'b'
    return {
      tone: playerWon ? 'win' : 'loss',
      text: playerWon ? 'Checkmate — You win!' : 'Checkmate — Stockfish wins',
      isGameOver: true,
    }
  }
  if (snapshot.isStalemate) {
    return { tone: 'draw', text: 'Draw — Stalemate', isGameOver: true }
  }
  if (snapshot.isInsufficientMaterial) {
    return {
      tone: 'draw',
      text: 'Draw — Insufficient material',
      isGameOver: true,
    }
  }
  if (snapshot.isThreefoldRepetition) {
    return {
      tone: 'draw',
      text: 'Draw — Threefold repetition',
      isGameOver: true,
    }
  }
  if (snapshot.isDrawByFiftyMoves) {
    return {
      tone: 'draw',
      text: 'Draw — 50-move rule',
      isGameOver: true,
    }
  }
  if (snapshot.isDraw) {
    return { tone: 'draw', text: 'Draw', isGameOver: true }
  }
  if (snapshot.inCheck) {
    return {
      tone: 'check',
      text:
        snapshot.turn === 'w'
          ? 'Check — Your turn (White)'
          : 'Check — Stockfish is thinking...',
      isGameOver: false,
    }
  }
  if (isEngineThinking || snapshot.turn === 'b') {
    return {
      tone: 'neutral',
      text: 'Stockfish is thinking...',
      isGameOver: false,
    }
  }
  return {
    tone: 'neutral',
    text: 'Your turn (White)',
    isGameOver: false,
  }
}

function getPvpGameStatus(
  game: OnlineGameRow,
  myColor: 'w' | 'b' | null,
  inCheck: boolean,
): GameStatus {
  if (game.status === 'waiting') {
    return {
      tone: 'neutral',
      text: 'Waiting for opponent to join...',
      isGameOver: false,
    }
  }
  if (game.status === 'abandoned') {
    return {
      tone: 'draw',
      text:
        game.endReason === 'aborted'
          ? 'Game aborted (too few moves — unrated)'
          : 'Room closed',
      isGameOver: true,
    }
  }
  if (game.status === 'completed') {
    if (game.winner === 'draw') {
      return {
        tone: 'draw',
        text: `Draw (${game.endReason.replace(/_/g, ' ')})`,
        isGameOver: true,
      }
    }
    const iWon =
      (game.winner === 'white' && myColor === 'w') ||
      (game.winner === 'black' && myColor === 'b')
    return {
      tone: iWon ? 'win' : 'loss',
      text: iWon
        ? `You win (${game.endReason.replace(/_/g, ' ')})!`
        : `${game.winner === 'white' ? game.whiteName : (game.blackName ?? 'Opponent')} wins (${game.endReason.replace(/_/g, ' ')})`,
      isGameOver: true,
    }
  }

  const isMyTurn = myColor !== null && game.turn === myColor
  const colorLabel = myColor === 'b' ? 'Black' : 'White'
  if (inCheck) {
    return {
      tone: 'check',
      text: isMyTurn
        ? `Check — Your turn (${colorLabel})`
        : 'Check — Opponent to move',
      isGameOver: false,
    }
  }
  return {
    tone: 'neutral',
    text: isMyTurn
      ? `Your turn (${colorLabel})`
      : `Waiting for ${game.turn === 'w' ? game.whiteName : (game.blackName ?? 'opponent')}...`,
    isGameOver: false,
  }
}

function parseOnlineMoves(movesJson: string): string[] {
  try {
    const parsed = JSON.parse(movesJson) as unknown
    return Array.isArray(parsed)
      ? parsed.filter((m): m is string => typeof m === 'string')
      : []
  } catch {
    return []
  }
}

const APP_STATE_STORAGE_KEY = 'ss-app-state-v1'
const CHESS_AI_STORAGE_KEY = 'ss-chess-ai-v1'

interface PersistedAppState {
  screen: 'start' | HubGameId
  selectedGame: HubGameId
  gameMode: 'ai' | 'pvp'
  difficultyId: string
  soloMatchKind: SoloMatchKind
  activeChessMatchKind: SoloMatchKind
  tabletopDifficulty: TabletopDifficulty
  showNotation: boolean
}

function hasSavedBoardHistory(storageKey: string): boolean {
  const saved = readStorage<{
    history?: unknown[]
    inSession?: boolean
    state?: { gameOver?: boolean }
  } | null>(storageKey, null)
  return Boolean(
    saved &&
      !saved.state?.gameOver &&
      (saved.inSession ||
        (Array.isArray(saved.history) && saved.history.length > 0)),
  )
}

interface PersistedChessAi {
  moves: string[]
  difficultyId?: string
  matchKind?: SoloMatchKind
  inSession?: boolean
  updatedAt?: number
}

function loadSavedChessGame(): Chess {
  const chess = new Chess()
  const saved = readStorage<PersistedChessAi | null>(CHESS_AI_STORAGE_KEY, null)
  if (saved && Array.isArray(saved.moves)) {
    for (const san of saved.moves) {
      if (typeof san !== 'string') break
      try {
        chess.move(san)
      } catch {
        break
      }
    }
  }
  return chess
}

function App() {
  const savedAppState = useMemo(
    () => readStorage<Partial<PersistedAppState> | null>(APP_STATE_STORAGE_KEY, null),
    [],
  )
  const savedOnlineRef = useMemo(() => readSavedOnlineGame(), [])

  // Keep Chess instance in a ref to preserve full move history, undo, and repetition state
  const [initialChess] = useState<Chess>(loadSavedChessGame)
  const gameRef = useRef<Chess>(initialChess)
  const gameSessionRef = useRef(0)
  const preMoveEvalRef = useRef<EngineEvaluation | null>(null)
  const restoredOnlineRef = useRef(false)
  const historyDepthRef = useRef(0)
  const fromPopStateRef = useRef(false)

  const [pendingRoomCode, setPendingRoomCode] = useState(getInitialRoomCode)
  const autoJoiningRoomRef = useRef<string | null>(null)
  const shouldRestoreOnlineRoom = Boolean(
    !pendingRoomCode &&
      savedOnlineRef &&
      savedAppState?.screen &&
      savedAppState.screen !== 'start' &&
      savedAppState.gameMode === 'pvp',
  )
  const initialScreen: 'start' | HubGameId = pendingRoomCode
    ? 'start'
    : (savedAppState?.screen ?? 'start')
  const [showSplash, setShowSplash] = useState(
    () => initialScreen === 'start' && !pendingRoomCode,
  )
  const [selectedGame, setSelectedGame] = useState<HubGameId>(
    () => savedAppState?.selectedGame ?? 'chess',
  )
  const [screen, setScreen] = useState<'start' | HubGameId>(initialScreen)
  const [gameMode, setGameMode] = useState<'ai' | 'pvp'>(() =>
    shouldRestoreOnlineRoom ? 'pvp' : (savedAppState?.gameMode ?? 'ai'),
  )
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [tutorialOpen, setTutorialOpen] = useState(false)
  const [tutorialGame, setTutorialGame] = useState<HubGameId>('chess')
  const [showNotation, setShowNotation] = useState(
    () => savedAppState?.showNotation ?? true,
  )
  const [soundEffectsEnabled, setSoundEffectsEnabledState] = useState<boolean>(
    isSoundEffectsEnabled,
  )
  const lastPvpSoundKeyRef = useRef<string | null>(null)

  const handleSoundEffectsChange = useCallback((enabled: boolean) => {
    setSoundEffectsEnabledState(enabled)
    setSoundEffectsEnabled(enabled)
    if (enabled) {
      playSoundEffect('move')
    }
  }, [])

  const [snapshot, setSnapshot] = useState<GameSnapshot>(() =>
    createSnapshot(initialChess),
  )
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null)
  const [legalTargets, setLegalTargets] = useState<LegalTarget[]>([])
  const [difficultyId, setDifficultyId] = useState<string>(
    () => savedAppState?.difficultyId ?? 'casual',
  )
  const [soloMatchKind, setSoloMatchKind] = useState<SoloMatchKind>(
    () => savedAppState?.soloMatchKind ?? 'practice',
  )
  const [activeChessMatchKind, setActiveChessMatchKind] =
    useState<SoloMatchKind>(
      () => savedAppState?.activeChessMatchKind ?? 'practice',
    )
  const [tabletopDifficulty, setTabletopDifficulty] =
    useState<TabletopDifficulty>(
      () => savedAppState?.tabletopDifficulty ?? 'medium',
    )
  const [tabletopLaunchConfig, setTabletopLaunchConfig] = useState<{
    game: Exclude<HubGameId, 'chess'>
    difficulty: TabletopDifficulty
    matchKind: SoloMatchKind
    startNew: boolean
    nonce: number
  } | null>(null)
  const [evalLabel, setEvalLabel] = useState<string>('0.0')
  const [chessInSession, setChessInSession] = useState<boolean>(() => {
    const saved = readStorage<PersistedChessAi | null>(
      CHESS_AI_STORAGE_KEY,
      null,
    )
    return Boolean(
      !initialChess.isGameOver() &&
        (saved?.inSession || (saved?.moves?.length ?? 0) > 0),
    )
  })
  const [cloudSyncTick, setCloudSyncTick] = useState(0)
  const [networkOnline, setNetworkOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )
  const recordedAiSessionRef = useRef<number>(-1)

  useEffect(() => {
    writeStorage<PersistedAppState>(APP_STATE_STORAGE_KEY, {
      screen,
      selectedGame,
      gameMode,
      difficultyId,
      soloMatchKind,
      activeChessMatchKind,
      tabletopDifficulty,
      showNotation,
    })
  }, [
    activeChessMatchKind,
    difficultyId,
    gameMode,
    screen,
    selectedGame,
    showNotation,
    soloMatchKind,
    tabletopDifficulty,
  ])

  // Sync in-app screen transitions with browser history so Back button & mobile swipe-back work
  useEffect(() => {
    const validScreens = new Set(['start', 'chess', 'reversi', 'connect4', 'checkers'])
    const baseUrl = window.location.pathname + window.location.search
    if (!window.history.state || !validScreens.has(window.history.state.screen)) {
      window.history.replaceState(
        { screen: initialScreen },
        '',
        initialScreen === 'start' ? baseUrl : `${baseUrl}#${initialScreen}`,
      )
    }

    const handlePopState = (event: PopStateEvent) => {
      const next = event.state?.screen
      const target: 'start' | HubGameId = validScreens.has(next)
        ? (next as 'start' | HubGameId)
        : 'start'
      fromPopStateRef.current = true
      if (target === 'start' && historyDepthRef.current > 0) {
        historyDepthRef.current -= 1
      }
      setScreen(target)
    }

    window.addEventListener('popstate', handlePopState)
    return () => {
      window.removeEventListener('popstate', handlePopState)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (fromPopStateRef.current) {
      fromPopStateRef.current = false
      return
    }
    const baseUrl = window.location.pathname + window.location.search
    const currentHistoryScreen = window.history.state?.screen
    if (screen !== 'start' && currentHistoryScreen !== screen) {
      window.history.pushState({ screen }, '', `${baseUrl}#${screen}`)
      historyDepthRef.current += 1
    } else if (screen === 'start' && currentHistoryScreen !== 'start') {
      window.history.replaceState({ screen: 'start' }, '', baseUrl)
    }
  }, [screen])

  const handleBackToHub = useCallback(() => {
    setCloudSyncTick((t) => t + 1)
    if (
      historyDepthRef.current > 0 &&
      window.history.state?.screen === screen
    ) {
      window.history.back()
      return
    }
    setScreen('start')
  }, [screen])

  const difficulty = useMemo(
    () => DIFFICULTIES.find((d) => d.id === difficultyId) ?? DIFFICULTIES[1],
    [difficultyId],
  )

  const {
    canPromptInstall,
    showIosHint,
    isInstalled,
    dismissed: installDismissed,
    promptInstall,
    dismiss: dismissInstall,
  } = useInstallPrompt()

  const {
    isReady: isEngineReady,
    isThinking: isEngineThinking,
    error: engineError,
    askForMove,
    evaluatePosition,
    stopThinking,
  } = useStockfish()

  const {
    engineMode: coachEngineMode,
    setEngineMode: setCoachEngineMode,
    modelId: coachModelId,
    setModelId: setCoachModelId,
    status: coachStatus,
    progress: coachProgress,
    progressText: coachProgressText,
    error: coachError,
    isCommenting,
    comments,
    supportsWebGPU,
    loadCoach,
    unloadCoach,
    commentOnMove,
    clearComments,
  } = useLocalCoach()

  const {
    engine: ttsEngine,
    setEngine: setTtsEngine,
    kokoroDtype,
    systemVoices,
    systemVoiceUri,
    setSystemVoiceUri,
    status: ttsStatus,
    progress: ttsProgress,
    progressText: ttsProgressText,
    error: ttsError,
    isSpeaking,
    isSynthesizing,
    voice: ttsVoice,
    autoSpeak,
    setVoice: setTtsVoice,
    setAutoSpeak,
    loadTTS,
    unloadTTS,
    speak,
    stopSpeaking,
    unlockAudio,
  } = useKokoroTTS()

  const {
    userId,
    userEmail,
    isSignedIn,
    displayName,
    setDisplayName,
    profile,
    isAuthenticating,
    authError,
    clearAuthError,
    isConfigured: isBackendConfigured,
    linkedAccounts,
    availableProviders,
    isLoadingSocial,
    refreshSocialAccounts,
    signInWithEmail,
    signUpWithEmail,
    signInWithOAuth,
    updateDisplayName,
    linkOAuthProvider,
    unlinkOAuthProvider,
    ensureSignedIn,
    signOut,
  } = useAuth(networkOnline)

  const effectiveOnline = networkOnline && isBackendConfigured && isSignedIn
  const isChessRanked =
    gameMode === 'ai' && activeChessMatchKind === 'ranked' && effectiveOnline

  const handleMatchFound = useCallback((game: OnlineGameRow) => {
    const targetGame = (game.gameType ?? 'chess') as HubGameId
    setSelectedSquare(null)
    setLegalTargets([])
    setSelectedGame(targetGame)
    setGameMode('pvp')
    setScreen(targetGame)
  }, [])

  const {
    activeGame: onlineGame,
    recentRooms,
    myColor,
    myRole,
    spectators,
    isSearchingMatch,
    isBusy: isMultiplayerBusy,
    error: mpError,
    createRoom,
    joinRoom,
    reopenRoom,
    removeRecentRoom,
    startQuickMatch,
    cancelQuickMatch,
    submitOnlineMove,
    submitTabletopMove,
    resignOnlineGame,
    challengeWinner,
    restoreGame,
    leaveOnlineGame,
  } = useMultiplayerGame(userId, handleMatchFound)

  // Restore an active online room only if the user refreshed while inside that game
  useEffect(() => {
    if (
      restoredOnlineRef.current ||
      !shouldRestoreOnlineRoom ||
      !savedOnlineRef ||
      !effectiveOnline ||
      !isBackendConfigured
    ) {
      return
    }
    restoredOnlineRef.current = true
    let cancelled = false

    const resumeRoom = async () => {
      if (!userId) {
        const auth = await ensureSignedIn()
        if (!auth || cancelled) return
      }
      const restored = await restoreGame(savedOnlineRef.gameId)
      if (cancelled) return
      if (restored) {
        const targetGame = (restored.gameType ?? 'chess') as HubGameId
        setSelectedGame(targetGame)
        setGameMode('pvp')
        setScreen(targetGame)
      } else {
        setGameMode('ai')
        setScreen('start')
      }
    }

    void resumeRoom()
    return () => {
      cancelled = true
    }
  }, [
    effectiveOnline,
    ensureSignedIn,
    isBackendConfigured,
    restoreGame,
    savedOnlineRef,
    shouldRestoreOnlineRoom,
    userId,
  ])

  useEffect(() => {
    const handleOnline = () => setNetworkOnline(true)
    const handleOffline = () => setNetworkOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const syncFromGame = useCallback(
    (options?: {
      skipCloudSync?: boolean
      inSession?: boolean
      immediate?: boolean
      matchKindOverride?: SoloMatchKind
    }) => {
      const game = gameRef.current!
      const nextSnap = createSnapshot(game)
      setSnapshot(nextSnap)
      const moves = game.history()
      const nextInSession =
        options?.inSession !== undefined
          ? options.inSession
          : !game.isGameOver() && (chessInSession || moves.length > 0)
      setChessInSession(nextInSession)
      const effectiveMatchKind =
        options?.matchKindOverride ?? activeChessMatchKind
      const now = Date.now()
      const payload: PersistedChessAi = {
        moves,
        difficultyId,
        matchKind: effectiveMatchKind,
        inSession: nextInSession,
        updatedAt: now,
      }
      writeStorage<PersistedChessAi>(CHESS_AI_STORAGE_KEY, payload)
      if (!options?.skipCloudSync) {
        const active = nextInSession && !game.isGameOver()
        syncSessionToCloud(
          'chess',
          active
            ? {
                moves,
                difficultyId,
                matchKind: effectiveMatchKind,
                inSession: true,
              }
            : null,
          Boolean(options?.immediate) || !active,
        )
      }
    },
    [activeChessMatchKind, chessInSession, difficultyId],
  )

  // Pull & subscribe to real-time cross-device solo sessions on the user's PocketBase profile
  useEffect(() => {
    if (!effectiveOnline || !userId) return
    let cancelled = false

    const applyCloudUpdates = (updated: CloudGameKey[]) => {
      if (cancelled || updated.length === 0) return

      if (updated.includes('chess') && gameMode === 'ai') {
        const saved = readStorage<PersistedChessAi | null>(
          CHESS_AI_STORAGE_KEY,
          null,
        )
        gameRef.current = loadSavedChessGame()
        if (saved?.difficultyId) {
          setDifficultyId(saved.difficultyId)
        }
        if (saved?.matchKind) {
          setActiveChessMatchKind(saved.matchKind)
        }
        setChessInSession(
          Boolean(
            !gameRef.current.isGameOver() &&
              (saved?.inSession || (saved?.moves?.length ?? 0) > 0),
          ),
        )
        setSnapshot(createSnapshot(gameRef.current))
      }
      setCloudSyncTick((t) => t + 1)
    }

    const syncFromCloud = async () => {
      const updated = await pullCloudSessionsIntoLocal()
      applyCloudUpdates(updated)
    }

    void syncFromCloud()
    const unsubscribe = subscribeCloudSessions(userId, applyCloudUpdates)

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncFromCloud()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      cancelled = true
      unsubscribe()
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [effectiveOnline, gameMode, userId])

  const clearSelection = useCallback(() => {
    setSelectedSquare(null)
    setLegalTargets([])
  }, [])

  const primePreMoveEval = useCallback(
    async (fenToEval: string, session: number) => {
      const result = await evaluatePosition(fenToEval, 10)
      if (!result || session !== gameSessionRef.current) return
      if (gameRef.current.fen() !== fenToEval) return
      preMoveEvalRef.current = result
      setEvalLabel(formatEvalLabel(result.evalCp, result.mate))
    },
    [evaluatePosition],
  )

  useEffect(() => {
    if (!isEngineReady || gameMode !== 'ai') return
    const game = gameRef.current!
    if (game.isGameOver()) return
    if (game.turn() === 'w') {
      void primePreMoveEval(game.fen(), gameSessionRef.current)
      return
    }
    // If the user refreshed while it was Stockfish's turn, resume Black's move
    const session = gameSessionRef.current
    const fen = game.fen()
    void askForMove(fen, difficulty.skillLevel, difficulty.depth).then(
      (reply) => {
        if (!reply?.bestMove || session !== gameSessionRef.current) return
        if (game.turn() !== 'b' || game.isGameOver()) return
        const from = reply.bestMove.slice(0, 2)
        const to = reply.bestMove.slice(2, 4)
        const promotion =
          reply.bestMove.length > 4 ? reply.bestMove[4] : undefined
        try {
          const blackMove = game.move({ from, to, promotion })
          if (blackMove) {
            playSoundEffect(
              game.isGameOver()
                ? 'gameover'
                : game.inCheck()
                  ? 'check'
                  : blackMove.captured
                    ? 'capture'
                    : 'move',
            )
            syncFromGame()
            if (!game.isGameOver()) {
              void primePreMoveEval(game.fen(), session)
            }
          }
        } catch {
          // Ignore invalid move if state changed concurrently
        }
      },
    )
  }, [
    askForMove,
    difficulty.depth,
    difficulty.skillLevel,
    gameMode,
    isEngineReady,
    primePreMoveEval,
    syncFromGame,
  ])

  const handleAfterPlayerMove = useCallback(
    async (
      move: Move,
      preFen: string,
      postFen: string,
      preEval: EngineEvaluation | null,
      session: number,
    ) => {
      const game = gameRef.current

      const postEval = game.isGameOver()
        ? null
        : await evaluatePosition(postFen, 10)

      if (session !== gameSessionRef.current) return

      if (postEval) {
        setEvalLabel(formatEvalLabel(postEval.evalCp, postEval.mate))
      }

      if (!isChessRanked) {
        const analysis = buildMoveAnalysis({
          move,
          preFen,
          postFen,
          gameAfterMove: game,
          preEval,
          postEval,
        })

        void commentOnMove(analysis, {
          onlineAllowed: effectiveOnline,
        }).then((comment) => {
          if (comment && autoSpeak) {
            speak(comment)
          }
        })
      }

      if (game.isGameOver()) {
        if (isChessRanked && recordedAiSessionRef.current !== session) {
          recordedAiSessionRef.current = session
          const outcome: 'win' | 'loss' | 'draw' = game.isCheckmate()
            ? game.turn() === 'b'
              ? 'win'
              : 'loss'
            : 'draw'
          void recordAiGameResult(
            difficulty.id as Exclude<
              LeaderboardCategory,
              'pvp' | 'reversi_pvp' | 'connect4_pvp' | 'checkers_pvp'
            >,
            outcome,
            displayName || undefined,
          ).catch(() => {})
        }
        return
      }
      if (game.turn() !== 'b') return

      const blunderRate = difficulty.blunderRate ?? 0
      let chosenUci: string | null = null
      if (blunderRate > 0 && Math.random() < blunderRate) {
        await new Promise((resolve) => window.setTimeout(resolve, 340))
        if (session !== gameSessionRef.current) return
        chosenUci = pickHumanSlipMove(game)
      } else {
        const reply = await askForMove(
          postFen,
          difficulty.skillLevel,
          difficulty.depth,
        )
        chosenUci = reply?.bestMove ?? null
      }

      if (!chosenUci || session !== gameSessionRef.current) return
      if (game.turn() !== 'b' || game.isGameOver()) return

      const from = chosenUci.slice(0, 2)
      const to = chosenUci.slice(2, 4)
      const promotion = chosenUci.length > 4 ? chosenUci[4] : undefined

      try {
        const blackMove = game.move({ from, to, promotion })
        if (blackMove) {
          playSoundEffect(
            game.isGameOver()
              ? 'gameover'
              : game.inCheck()
                ? 'check'
                : blackMove.captured
                  ? 'capture'
                  : 'move',
          )
          syncFromGame()
          if (game.isGameOver()) {
            if (isChessRanked && recordedAiSessionRef.current !== session) {
              recordedAiSessionRef.current = session
              const outcome: 'win' | 'loss' | 'draw' = game.isCheckmate()
                ? game.turn() === 'b'
                  ? 'win'
                  : 'loss'
                : 'draw'
              void recordAiGameResult(
                difficulty.id as Exclude<
                  LeaderboardCategory,
                  'pvp' | 'reversi_pvp' | 'connect4_pvp' | 'checkers_pvp'
                >,
                outcome,
                displayName || undefined,
              ).catch(() => {})
            }
          } else {
            void primePreMoveEval(game.fen(), session)
          }
        }
      } catch {
        // Ignore invalid engine reply if board state changed concurrently
      }
    },
    [
      askForMove,
      autoSpeak,
      commentOnMove,
      difficulty.blunderRate,
      difficulty.depth,
      difficulty.id,
      difficulty.skillLevel,
      displayName,
      effectiveOnline,
      evaluatePosition,
      isChessRanked,
      primePreMoveEval,
      speak,
      syncFromGame,
      ttsStatus,
    ],
  )

  // Compute PvP board state derived from the Realtime PocketBase record
  const pvpDerived = useMemo(() => {
    if (!onlineGame) return null
    const chess = new Chess()
    const history = parseOnlineMoves(onlineGame.movesJson)
    for (const san of history) {
      try {
        chess.move(san)
      } catch {
        break
      }
    }
    return createSnapshot(chess)
  }, [onlineGame])

  const activeSnapshot =
    gameMode === 'pvp' && pvpDerived ? pvpDerived : snapshot

  // Play subtle sound effects when a new online PvP move arrives (yours or opponent's)
  useEffect(() => {
    if (gameMode !== 'pvp' || !onlineGame || !pvpDerived) {
      lastPvpSoundKeyRef.current = null
      return
    }
    const moveCount = pvpDerived.history.length
    const key = `${onlineGame.id}:${moveCount}`
    const prevKey = lastPvpSoundKeyRef.current
    lastPvpSoundKeyRef.current = key

    if (!prevKey || !prevKey.startsWith(`${onlineGame.id}:`)) {
      return
    }
    const prevCount = Number.parseInt(prevKey.split(':')[1] || '0', 10)
    if (moveCount > prevCount) {
      const lastSan = pvpDerived.history[moveCount - 1] || ''
      if (onlineGame.status === 'completed' || pvpDerived.isCheckmate || pvpDerived.isDraw) {
        playSoundEffect('gameover')
      } else if (pvpDerived.inCheck || lastSan.includes('+') || lastSan.includes('#')) {
        playSoundEffect('check')
      } else if (lastSan.includes('x')) {
        playSoundEffect('capture')
      } else {
        playSoundEffect('move')
      }
    }
  }, [gameMode, onlineGame, pvpDerived])

  const attemptMove = useCallback(
    (from: string, to: string): boolean => {
      if (gameMode === 'pvp') {
        if (
          !onlineGame ||
          onlineGame.status !== 'active' ||
          !myColor ||
          onlineGame.turn !== myColor ||
          isMultiplayerBusy
        ) {
          return false
        }

        // Validate move locally first for snappy snap-back on illegal drops
        try {
          const validator = new Chess(onlineGame.fen)
          const legal = validator.move({ from, to, promotion: 'q' })
          if (!legal) return false
        } catch {
          return false
        }

        clearSelection()
        void submitOnlineMove(from, to, 'q')
        return true
      }

      const game = gameRef.current
      if (game.isGameOver() || game.turn() !== 'w' || isEngineThinking) {
        return false
      }

      const preFen = game.fen()
      const preEval = preMoveEvalRef.current

      try {
        const move = game.move({ from, to, promotion: 'q' })
        if (!move) return false

        playSoundEffect(
          game.isGameOver()
            ? 'gameover'
            : game.inCheck()
              ? 'check'
              : move.captured
                ? 'capture'
                : 'move',
        )

        if (autoSpeak) {
          unlockAudio()
        }

        preMoveEvalRef.current = null
        clearSelection()
        syncFromGame()

        const session = gameSessionRef.current
        const postFen = game.fen()
        void handleAfterPlayerMove(move, preFen, postFen, preEval, session)

        return true
      } catch {
        return false
      }
    },
    [
      autoSpeak,
      clearSelection,
      gameMode,
      handleAfterPlayerMove,
      isEngineThinking,
      isMultiplayerBusy,
      myColor,
      onlineGame,
      submitOnlineMove,
      syncFromGame,
      ttsStatus,
      unlockAudio,
    ],
  )

  const handlePieceDrop = useCallback(
    ({ sourceSquare, targetSquare }: PieceDropHandlerArgs): boolean => {
      if (!targetSquare || sourceSquare === targetSquare) return false
      return attemptMove(sourceSquare, targetSquare)
    },
    [attemptMove],
  )

  const handleSquareClick = useCallback(
    ({ square }: SquareHandlerArgs) => {
      const mySide: Color = gameMode === 'pvp' ? (myColor ?? 'w') : 'w'
      const chessForLookup =
        gameMode === 'pvp' && onlineGame
          ? new Chess(onlineGame.fen)
          : gameRef.current

      if (gameMode === 'pvp') {
        if (
          !onlineGame ||
          onlineGame.status !== 'active' ||
          !myColor ||
          onlineGame.turn !== myColor ||
          isMultiplayerBusy
        ) {
          return
        }
      } else if (
        chessForLookup.isGameOver() ||
        chessForLookup.turn() !== 'w' ||
        isEngineThinking
      ) {
        return
      }

      const typedSquare = square as Square

      if (selectedSquare) {
        if (selectedSquare === typedSquare) {
          clearSelection()
          return
        }
        const moved = attemptMove(selectedSquare, typedSquare)
        if (moved) return
      }

      const piece = chessForLookup.get(typedSquare)
      if (piece && piece.color === mySide) {
        const moves = chessForLookup.moves({
          square: typedSquare,
          verbose: true,
        })
        setSelectedSquare(typedSquare)
        setLegalTargets(
          moves.map((m) => ({
            square: m.to,
            isCapture: Boolean(chessForLookup.get(m.to)),
          })),
        )
      } else {
        clearSelection()
      }
    },
    [
      attemptMove,
      clearSelection,
      gameMode,
      isEngineThinking,
      isMultiplayerBusy,
      myColor,
      onlineGame,
      selectedSquare,
    ],
  )

  const handleUndo = useCallback(() => {
    if (gameMode !== 'ai' || isChessRanked) return
    const game = gameRef.current
    if (game.history().length === 0) return

    const session = ++gameSessionRef.current
    preMoveEvalRef.current = null
    stopThinking()
    clearSelection()

    if (game.turn() === 'b') {
      game.undo()
    } else {
      game.undo()
      game.undo()
    }

    syncFromGame()
    if (isEngineReady && !game.isGameOver()) {
      void primePreMoveEval(game.fen(), session)
    }
  }, [
    clearSelection,
    gameMode,
    isChessRanked,
    isEngineReady,
    primePreMoveEval,
    stopThinking,
    syncFromGame,
  ])

  const handleNewGame = useCallback(() => {
    const session = ++gameSessionRef.current
    preMoveEvalRef.current = null
    stopThinking()
    stopSpeaking()
    gameRef.current.reset()
    setEvalLabel('0.0')
    clearSelection()
    clearComments()
    syncFromGame({ inSession: true, immediate: true })
    if (isEngineReady) {
      void primePreMoveEval(gameRef.current.fen(), session)
    }
  }, [
    clearComments,
    clearSelection,
    isEngineReady,
    primePreMoveEval,
    stopSpeaking,
    stopThinking,
    syncFromGame,
  ])

  const handleStartNewAiGame = useCallback(() => {
    leaveOnlineGame()
    const nextKind: SoloMatchKind = effectiveOnline ? soloMatchKind : 'practice'
    setSelectedGame('chess')
    setGameMode('ai')
    setActiveChessMatchKind(nextKind)
    const session = ++gameSessionRef.current
    recordedAiSessionRef.current = -1
    preMoveEvalRef.current = null
    stopThinking()
    stopSpeaking()
    gameRef.current.reset()
    setEvalLabel('0.0')
    clearSelection()
    clearComments()
    syncFromGame({
      inSession: true,
      immediate: true,
      matchKindOverride: nextKind,
    })
    if (isEngineReady) {
      void primePreMoveEval(gameRef.current.fen(), session)
    }
    setScreen('chess')
  }, [
    clearComments,
    clearSelection,
    effectiveOnline,
    isEngineReady,
    leaveOnlineGame,
    primePreMoveEval,
    soloMatchKind,
    stopSpeaking,
    stopThinking,
    syncFromGame,
  ])

  const handleEndChessGame = useCallback(() => {
    gameSessionRef.current += 1
    recordedAiSessionRef.current = -1
    preMoveEvalRef.current = null
    stopThinking()
    stopSpeaking()
    gameRef.current.reset()
    setEvalLabel('0.0')
    clearSelection()
    clearComments()
    setChessInSession(false)
    setSnapshot(createSnapshot(gameRef.current))
    removeStorage(CHESS_AI_STORAGE_KEY)
    syncSessionToCloud('chess', null, true)
    handleBackToHub()
  }, [
    clearComments,
    clearSelection,
    handleBackToHub,
    stopSpeaking,
    stopThinking,
  ])

  const handleLaunchTabletopGame = useCallback(
    (
      game: Exclude<HubGameId, 'chess'>,
      options: {
        difficulty: TabletopDifficulty
        matchKind: SoloMatchKind
        startNew: boolean
      },
    ) => {
      // If resuming an active online PvP match for this game, jump right back into it
      if (
        !options.startNew &&
        onlineGame &&
        onlineGame.gameType === game &&
        (onlineGame.status === 'active' || onlineGame.status === 'waiting')
      ) {
        setSelectedGame(game)
        setGameMode('pvp')
        setScreen(game)
        return
      }
      leaveOnlineGame()
      setGameMode('ai')
      setSelectedGame(game)
      setTabletopDifficulty(options.difficulty)
      setTabletopLaunchConfig({
        game,
        ...options,
        nonce: Date.now(),
      })
      setScreen(game)
    },
    [leaveOnlineGame, onlineGame],
  )

  const handleTabletopAiComplete = useCallback(
    (
      gamePrefix: 'reversi' | 'connect4' | 'checkers',
      diff: 'easy' | 'medium' | 'hard',
      outcome: 'win' | 'loss' | 'draw',
    ) => {
      if (!effectiveOnline || !isSignedIn) return
      const category = `${gamePrefix}_${diff}` as Exclude<
        LeaderboardCategory,
        'pvp' | 'reversi_pvp' | 'connect4_pvp' | 'checkers_pvp'
      >
      void recordAiGameResult(
        category,
        outcome,
        displayName || undefined,
      ).catch(() => {})
    },
    [displayName, effectiveOnline, isSignedIn],
  )

  const handleCreateRoom = useCallback(async () => {
    const auth = await ensureSignedIn()
    if (!auth) return
    const game = await createRoom(auth.profile.displayName, selectedGame)
    if (game) {
      const targetGame = (game.gameType ?? selectedGame) as HubGameId
      clearSelection()
      setSelectedGame(targetGame)
      setGameMode('pvp')
      setScreen(targetGame)
    }
  }, [clearSelection, createRoom, ensureSignedIn, selectedGame])

  const handleJoinRoom = useCallback(
    async (code: string) => {
      const auth = await ensureSignedIn()
      if (!auth) return
      const game = await joinRoom(code, auth.profile.displayName)
      if (game) {
        const targetGame = (game.gameType ?? 'chess') as HubGameId
        clearSelection()
        setSelectedGame(targetGame)
        setGameMode('pvp')
        setScreen(targetGame)
      }
    },
    [clearSelection, ensureSignedIn, joinRoom],
  )

  const handleDismissPendingRoom = useCallback(() => {
    autoJoiningRoomRef.current = null
    setPendingRoomCode('')
    clearPendingRoomStorage()
  }, [])

  // Deep-link auto-join: as soon as the user is signed in, take them directly into the invited room
  useEffect(() => {
    if (
      !pendingRoomCode ||
      !effectiveOnline ||
      !userId ||
      isAuthenticating ||
      autoJoiningRoomRef.current === pendingRoomCode
    ) {
      return
    }
    const targetCode = pendingRoomCode
    autoJoiningRoomRef.current = targetCode
    clearPendingRoomStorage()
    setPendingRoomCode('')
    void handleJoinRoom(targetCode)
  }, [
    effectiveOnline,
    handleJoinRoom,
    isAuthenticating,
    pendingRoomCode,
    userId,
  ])

  const handleReopenRoom = useCallback(
    async (entry: RecentRoomEntry) => {
      const auth = await ensureSignedIn()
      if (!auth) return
      const game = await reopenRoom(entry, auth.profile.displayName)
      if (game) {
        const targetGame = (game.gameType ?? entry.gameType ?? 'chess') as HubGameId
        clearSelection()
        setSelectedGame(targetGame)
        setGameMode('pvp')
        setScreen(targetGame)
      }
    },
    [clearSelection, ensureSignedIn, reopenRoom],
  )

  const handleStartQuickMatch = useCallback(async () => {
    const auth = await ensureSignedIn()
    if (!auth) return
    const game = await startQuickMatch(auth.profile.displayName, selectedGame)
    if (game) {
      const targetGame = (game.gameType ?? selectedGame) as HubGameId
      clearSelection()
      setSelectedGame(targetGame)
      setGameMode('pvp')
      setScreen(targetGame)
    }
  }, [clearSelection, ensureSignedIn, selectedGame, startQuickMatch])

  const handleChallengeWinner = useCallback(async () => {
    const auth = await ensureSignedIn()
    if (!auth) return
    clearSelection()
    await challengeWinner(auth.profile.displayName)
  }, [challengeWinner, clearSelection, ensureSignedIn])

  const handleOpenTutorial = useCallback((game: HubGameId) => {
    setTutorialGame(game)
    setTutorialOpen(true)
  }, [])

  const handleSplashFinish = useCallback(() => {
    setShowSplash(false)
  }, [])

  const status: GameStatus =
    gameMode === 'pvp' && onlineGame
      ? getPvpGameStatus(onlineGame, myColor, activeSnapshot.inCheck)
      : getAiGameStatus(activeSnapshot, isEngineThinking)

  const movePairs = useMemo<MovePair[]>(() => {
    const pairs: MovePair[] = []
    for (let i = 0; i < activeSnapshot.history.length; i += 2) {
      pairs.push({
        moveNumber: i / 2 + 1,
        white: activeSnapshot.history[i],
        black: activeSnapshot.history[i + 1],
      })
    }
    return pairs
  }, [activeSnapshot.history])

  const squareStyles = useMemo<Record<string, React.CSSProperties>>(() => {
    const styles: Record<string, React.CSSProperties> = {}

    if (activeSnapshot.lastMove) {
      styles[activeSnapshot.lastMove.from] = {
        backgroundColor: 'rgba(246, 246, 105, 0.58)',
      }
      styles[activeSnapshot.lastMove.to] = {
        backgroundColor: 'rgba(186, 202, 43, 0.65)',
      }
    }

    if (selectedSquare) {
      styles[selectedSquare] = {
        backgroundColor: 'rgba(246, 246, 105, 0.72)',
      }

      for (const target of legalTargets) {
        styles[target.square] = {
          ...styles[target.square],
          background: target.isCapture
            ? 'radial-gradient(circle, transparent 54%, rgba(0, 0, 0, 0.18) 56%, rgba(0, 0, 0, 0.18) 68%, transparent 70%)'
            : 'radial-gradient(circle, rgba(0, 0, 0, 0.18) 22%, transparent 24%)',
        }
      }
    }

    if (activeSnapshot.kingInCheckSquare) {
      styles[activeSnapshot.kingInCheckSquare] = {
        background:
          'radial-gradient(circle, rgba(239, 68, 68, 0.85) 0%, rgba(239, 68, 68, 0.35) 75%)',
      }
    }

    return styles
  }, [
    activeSnapshot.kingInCheckSquare,
    activeSnapshot.lastMove,
    legalTargets,
    selectedSquare,
  ])

  const canPlayerMove =
    gameMode === 'pvp'
      ? Boolean(
          onlineGame &&
            onlineGame.status === 'active' &&
            myColor &&
            onlineGame.turn === myColor &&
            !isMultiplayerBusy,
        )
      : isEngineReady &&
        !isEngineThinking &&
        !status.isGameOver &&
        activeSnapshot.turn === 'w'

  const boardOrientation: 'white' | 'black' =
    gameMode === 'pvp' && myColor === 'b' ? 'black' : 'white'

  const boardOptions = useMemo<ChessboardOptions>(
    () => ({
      id: 'offline-chess-board',
      position: activeSnapshot.fen,
      onPieceDrop: handlePieceDrop,
      onSquareClick: handleSquareClick,
      allowDragging: canPlayerMove,
      boardOrientation,
      showNotation,
      animationDurationInMs: 180,
      pieces: classicPieces,
      squareStyles,
      darkSquareStyle: { backgroundColor: '#769656' },
      lightSquareStyle: { backgroundColor: '#eeeed2' },
      darkSquareNotationStyle: { color: '#eeeed2', fontWeight: 700 },
      lightSquareNotationStyle: { color: '#769656', fontWeight: 700 },
      boardStyle: {
        borderRadius: '6px',
        boxShadow: '0 16px 40px rgba(0, 0, 0, 0.45)',
      },
    }),
    [
      activeSnapshot.fen,
      boardOrientation,
      canPlayerMove,
      handlePieceDrop,
      handleSquareClick,
      showNotation,
      squareStyles,
    ],
  )

  const activeOnlineGameType =
    onlineGame &&
    (onlineGame.status === 'active' || onlineGame.status === 'waiting')
      ? (onlineGame.gameType ?? 'chess')
      : null

  const hasActiveGame =
    (gameMode === 'ai' &&
      (chessInSession || snapshot.history.length > 0) &&
      !status.isGameOver) ||
    activeOnlineGameType === 'chess'

  const hasSavedTabletopGame = useMemo(
    () => ({
      reversi:
        hasSavedBoardHistory('ss-reversi-state-v1') ||
        activeOnlineGameType === 'reversi',
      connect4:
        hasSavedBoardHistory('ss-connect4-state-v1') ||
        activeOnlineGameType === 'connect4',
      checkers:
        hasSavedBoardHistory('ss-checkers-state-v1') ||
        activeOnlineGameType === 'checkers',
    }),
    // Re-evaluate whenever returning to Hub or after cloud sync completes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeOnlineGameType, cloudSyncTick, screen],
  )

  return (
    <>
      {showSplash && (
        <SplashScreen
          isEngineReady={isEngineReady}
          onFinish={handleSplashFinish}
        />
      )}

      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        displayName={displayName}
        userEmail={userEmail}
        profile={profile}
        isBusy={isAuthenticating}
        isLoadingSocial={isLoadingSocial}
        linkedAccounts={linkedAccounts}
        availableProviders={availableProviders}
        onRefreshSocial={refreshSocialAccounts}
        onUpdateDisplayName={updateDisplayName}
        onLinkProvider={linkOAuthProvider}
        onUnlinkProvider={unlinkOAuthProvider}
        onSignOut={async () => {
          setProfileOpen(false)
          leaveOnlineGame()
          await signOut()
        }}
      />

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        showNotation={showNotation}
        onShowNotationChange={setShowNotation}
        soundEffectsEnabled={soundEffectsEnabled}
        onSoundEffectsChange={handleSoundEffectsChange}
        effectiveOnline={effectiveOnline}
        coachEngineMode={coachEngineMode}
        onCoachEngineModeChange={setCoachEngineMode}
        coachModelId={coachModelId}
        onCoachModelChange={setCoachModelId}
        coachStatus={coachStatus}
        coachProgress={coachProgress}
        coachProgressText={coachProgressText}
        coachError={coachError}
        supportsWebGPU={supportsWebGPU}
        onLoadCoach={() => void loadCoach()}
        onUnloadCoach={() => void unloadCoach()}
        ttsEngine={ttsEngine}
        onTtsEngineChange={setTtsEngine}
        kokoroDtype={kokoroDtype}
        ttsStatus={ttsStatus}
        ttsProgress={ttsProgress}
        ttsProgressText={ttsProgressText}
        ttsError={ttsError}
        isSpeaking={isSpeaking}
        ttsVoice={ttsVoice}
        systemVoices={systemVoices}
        systemVoiceUri={systemVoiceUri}
        autoSpeak={autoSpeak}
        onTtsVoiceChange={setTtsVoice}
        onSystemVoiceChange={setSystemVoiceUri}
        onTestVoice={() =>
          speak('Welcome to Scales and Squares! Ready for a fine match?')
        }
        onAutoSpeakChange={setAutoSpeak}
        onLoadTTS={loadTTS}
        onUnloadTTS={unloadTTS}
        onStopSpeaking={stopSpeaking}
        canPromptInstall={canPromptInstall}
        isInstalled={isInstalled}
        onPromptInstall={() => void promptInstall()}
        onOpenRules={() => {
          setSettingsOpen(false)
          handleOpenTutorial(screen === 'start' ? selectedGame : screen)
        }}
      />

      <ShareRoomModal
        open={shareOpen}
        roomCode={onlineGame?.roomCode ?? null}
        onClose={() => setShareOpen(false)}
      />

      <HowToPlayModal
        open={tutorialOpen}
        gameId={tutorialGame}
        onSelectGame={setTutorialGame}
        onClose={() => setTutorialOpen(false)}
        ttsEngine={ttsEngine}
        ttsStatus={ttsStatus}
        ttsProgress={ttsProgress}
        ttsProgressText={ttsProgressText}
        ttsError={ttsError}
        isSpeaking={isSpeaking}
        isSynthesizing={isSynthesizing}
        onSpeak={speak}
        onStopSpeaking={stopSpeaking}
      />

      {screen === 'start' ? (
        <StartScreen
          selectedGame={selectedGame}
          onSelectGame={setSelectedGame}
          hasActiveChessGame={hasActiveGame}
          isEngineReady={isEngineReady}
          networkOnline={networkOnline}
          isBackendConfigured={isBackendConfigured}
          difficulties={DIFFICULTIES}
          chessDifficultyId={difficultyId}
          onChessDifficultyChange={setDifficultyId}
          tabletopDifficulty={tabletopDifficulty}
          onTabletopDifficultyChange={setTabletopDifficulty}
          soloMatchKind={soloMatchKind}
          onSoloMatchKindChange={setSoloMatchKind}
          isSignedIn={isSignedIn}
          userEmail={userEmail}
          displayName={displayName}
          onDisplayNameChange={setDisplayName}
          initialRoomCode={pendingRoomCode}
          pendingRoomCode={pendingRoomCode}
          onDismissPendingRoom={handleDismissPendingRoom}
          isAuthenticating={isAuthenticating}
          isMultiplayerBusy={isMultiplayerBusy}
          isSearchingMatch={isSearchingMatch}
          authError={authError}
          multiplayerError={mpError}
          onSignInEmail={async (email, password) => {
            const res = await signInWithEmail(email, password)
            return Boolean(res)
          }}
          onSignUpEmail={async (email, password, name) => {
            const res = await signUpWithEmail(email, password, name)
            return Boolean(res)
          }}
          onSignInOAuth={async (provider) => {
            const res = await signInWithOAuth(provider)
            return Boolean(res)
          }}
          onClearAuthError={clearAuthError}
          onOpenProfile={() => setProfileOpen(true)}
          onStartNewChess={handleStartNewAiGame}
          onResumeChess={() => setScreen('chess')}
          onLaunchTabletopGame={handleLaunchTabletopGame}
          hasSavedTabletopGame={hasSavedTabletopGame}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenTutorial={handleOpenTutorial}
          onCreateRoom={() => void handleCreateRoom()}
          onJoinRoom={(code) => void handleJoinRoom(code)}
          recentRooms={recentRooms}
          onReopenRoom={(entry) => void handleReopenRoom(entry)}
          onRemoveRecentRoom={removeRecentRoom}
          onStartQuickMatch={() => void handleStartQuickMatch()}
          onCancelQuickMatch={() => void cancelQuickMatch()}
          canPromptInstall={canPromptInstall}
          showIosHint={showIosHint}
          installDismissed={installDismissed}
          onPromptInstall={() => void promptInstall()}
          onDismissInstall={dismissInstall}
        />
      ) : screen === 'reversi' ? (
        <ReversiBoard
          key={
            gameMode === 'pvp' && onlineGame?.gameType === 'reversi'
              ? `reversi-pvp-${onlineGame.id}`
              : tabletopLaunchConfig?.game === 'reversi'
                ? tabletopLaunchConfig.nonce
                : 'reversi-restored'
          }
          online={
            gameMode === 'pvp' && onlineGame?.gameType === 'reversi'
              ? {
                  game: onlineGame,
                  myColor,
                  myRole,
                  spectators,
                  isBusy: isMultiplayerBusy,
                  error: mpError,
                  onSubmitMove: submitTabletopMove,
                  onResign: resignOnlineGame,
                  onChallengeWinner: handleChallengeWinner,
                  onShareRoom: () => setShareOpen(true),
                  onLeaveRoom: () => {
                    leaveOnlineGame()
                    setGameMode('ai')
                    setScreen('start')
                  },
                }
              : null
          }
          matchKind={
            effectiveOnline
              ? (tabletopLaunchConfig?.game === 'reversi'
                  ? tabletopLaunchConfig.matchKind
                  : soloMatchKind)
              : 'practice'
          }
          launchConfig={
            tabletopLaunchConfig?.game === 'reversi'
              ? tabletopLaunchConfig
              : null
          }
          onBackToHub={handleBackToHub}
          onOpenSettings={() => setSettingsOpen(true)}
          onGameComplete={(diff, outcome) =>
            handleTabletopAiComplete('reversi', diff, outcome)
          }
        />
      ) : screen === 'connect4' ? (
        <Connect4Board
          key={
            gameMode === 'pvp' && onlineGame?.gameType === 'connect4'
              ? `connect4-pvp-${onlineGame.id}`
              : tabletopLaunchConfig?.game === 'connect4'
                ? tabletopLaunchConfig.nonce
                : 'connect4-restored'
          }
          online={
            gameMode === 'pvp' && onlineGame?.gameType === 'connect4'
              ? {
                  game: onlineGame,
                  myColor,
                  myRole,
                  spectators,
                  isBusy: isMultiplayerBusy,
                  error: mpError,
                  onSubmitMove: submitTabletopMove,
                  onResign: resignOnlineGame,
                  onChallengeWinner: handleChallengeWinner,
                  onShareRoom: () => setShareOpen(true),
                  onLeaveRoom: () => {
                    leaveOnlineGame()
                    setGameMode('ai')
                    setScreen('start')
                  },
                }
              : null
          }
          matchKind={
            effectiveOnline
              ? (tabletopLaunchConfig?.game === 'connect4'
                  ? tabletopLaunchConfig.matchKind
                  : soloMatchKind)
              : 'practice'
          }
          launchConfig={
            tabletopLaunchConfig?.game === 'connect4'
              ? tabletopLaunchConfig
              : null
          }
          onBackToHub={handleBackToHub}
          onOpenSettings={() => setSettingsOpen(true)}
          onGameComplete={(diff, outcome) =>
            handleTabletopAiComplete('connect4', diff, outcome)
          }
        />
      ) : screen === 'checkers' ? (
        <CheckersBoard
          key={
            gameMode === 'pvp' && onlineGame?.gameType === 'checkers'
              ? `checkers-pvp-${onlineGame.id}`
              : tabletopLaunchConfig?.game === 'checkers'
                ? tabletopLaunchConfig.nonce
                : 'checkers-restored'
          }
          online={
            gameMode === 'pvp' && onlineGame?.gameType === 'checkers'
              ? {
                  game: onlineGame,
                  myColor,
                  myRole,
                  spectators,
                  isBusy: isMultiplayerBusy,
                  error: mpError,
                  onSubmitMove: submitTabletopMove,
                  onResign: resignOnlineGame,
                  onChallengeWinner: handleChallengeWinner,
                  onShareRoom: () => setShareOpen(true),
                  onLeaveRoom: () => {
                    leaveOnlineGame()
                    setGameMode('ai')
                    setScreen('start')
                  },
                }
              : null
          }
          matchKind={
            effectiveOnline
              ? (tabletopLaunchConfig?.game === 'checkers'
                  ? tabletopLaunchConfig.matchKind
                  : soloMatchKind)
              : 'practice'
          }
          launchConfig={
            tabletopLaunchConfig?.game === 'checkers'
              ? tabletopLaunchConfig
              : null
          }
          onBackToHub={handleBackToHub}
          onOpenSettings={() => setSettingsOpen(true)}
          onGameComplete={(diff, outcome) =>
            handleTabletopAiComplete('checkers', diff, outcome)
          }
        />
      ) : (
        <div className="app-shell">
          <header className="app-header">
            <div className="brand">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={handleBackToHub}
                aria-label="Back to Tavern Hub"
                title="Back to Hub"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-primary/30 bg-primary/10 text-primary"
                aria-hidden="true"
              >
                <Crown className="h-5 w-5" />
              </div>
              <div>
                <h1>Chess</h1>
                <p className="subtitle">
                  {gameMode === 'pvp' && onlineGame
                    ? `${onlineGame.whiteName} vs. ${onlineGame.blackName ?? 'Waiting...'}`
                    : `vs. Stockfish · ${difficulty.label}`}
                </p>
              </div>
            </div>

            <div className="header-badges" aria-label="Game controls and status">
              {gameMode === 'pvp' ? (
                <>
                  {myRole === 'spectator' && (
                    <Badge variant="secondary">Spectating</Badge>
                  )}
                  {onlineGame?.roomCode && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setShareOpen(true)}
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Share
                    </Button>
                  )}
                </>
              ) : (
                <>
                  {isChessRanked && <Badge variant="default">Ranked</Badge>}
                  {(engineError || !isEngineReady) && (
                    <Badge variant="warning">
                      {engineError ? 'Engine error' : 'Loading...'}
                    </Badge>
                  )}
                </>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setSettingsOpen(true)}
                aria-controls="settings-drawer"
                aria-expanded={settingsOpen}
                aria-label="Open Settings"
                title="Settings"
              >
                <Settings className="h-4 w-4" />
              </Button>
            </div>
          </header>

          <main className="workspace">
            <section className="board-column" aria-label="Chessboard">
              <div
                className={`status-banner status-${status.tone}`}
                role="status"
                aria-live="polite"
              >
                <span className="status-main">
                  <span className="status-dot" aria-hidden="true" />
                  <span>{status.text}</span>
                </span>
                {gameMode === 'pvp' && onlineGame && (
                  <span
                    className="eval-badge"
                    title={
                      onlineGame.isRated
                        ? 'Counts toward PvP Elo & Leaderboard'
                        : 'Friendly unrated match (does not affect leaderboard)'
                    }
                  >
                    {onlineGame.isRated ? 'Rated' : 'Friendly'}
                  </span>
                )}
                {gameMode === 'ai' && !isChessRanked && (
                  <span
                    className="eval-badge"
                    title="Stockfish position evaluation (White's perspective)"
                  >
                    Eval {evalLabel}
                  </span>
                )}
              </div>

              {gameMode === 'pvp' &&
                onlineGame?.status === 'waiting' &&
                onlineGame.roomCode && (
                  <div className="room-invite-banner">
                    <div>
                      <span className="panel-meta">Share Room Code</span>
                      <strong className="room-code-display">
                        {onlineGame.roomCode}
                      </strong>
                    </div>
                    <Button size="sm" onClick={() => setShareOpen(true)}>
                      <QrCode className="h-3.5 w-3.5" />
                      QR / Share Room
                    </Button>
                  </div>
                )}

              {(engineError || mpError) && (
                <div className="alert-error" role="alert">
                  {gameMode === 'pvp' ? mpError : engineError}
                </div>
              )}

              <div className="board-frame">
                <Chessboard options={boardOptions} />
              </div>

              <div className="controls-bar">
                {gameMode === 'pvp' ? (
                  <>
                    <div className="action-buttons">
                      {onlineGame?.status === 'completed' ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => void handleChallengeWinner()}
                            disabled={isMultiplayerBusy}
                          >
                            {myRole === 'spectator'
                              ? '⚔ Challenge the Winner'
                              : (onlineGame.winner === 'white' &&
                                    myColor === 'w') ||
                                  (onlineGame.winner === 'black' &&
                                    myColor === 'b')
                                ? 'Rematch'
                                : '⚔ Challenge Winner'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => {
                              leaveOnlineGame()
                              setScreen('start')
                            }}
                          >
                            Leave Room
                          </button>
                        </>
                      ) : myRole === 'spectator' ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            leaveOnlineGame()
                            setScreen('start')
                          }}
                        >
                          Leave Room
                        </button>
                      ) : onlineGame?.status === 'active' ||
                        onlineGame?.status === 'waiting' ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => void resignOnlineGame()}
                          disabled={isMultiplayerBusy}
                        >
                          {onlineGame.status === 'waiting'
                            ? 'Cancel Room'
                            : 'Resign'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            leaveOnlineGame()
                            setScreen('start')
                          }}
                        >
                          Back to Lobby
                        </button>
                      )}
                    </div>
                    <span className="panel-meta">
                      {myRole === 'spectator'
                        ? 'Spectating live'
                        : `Playing as ${myColor === 'b' ? 'Black' : 'White'}`}
                    </span>
                  </>
                ) : (
                  <>
                    <div className="action-buttons">
                      {!isChessRanked && (
                        <Button
                          variant="secondary"
                          onClick={handleUndo}
                          disabled={snapshot.history.length === 0}
                        >
                          <Undo2 className="h-4 w-4" />
                          Undo
                        </Button>
                      )}
                      <Button onClick={handleNewGame}>
                        <RotateCcw className="h-4 w-4" />
                        New Game
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={handleEndChessGame}
                      >
                        <Flag className="h-4 w-4" />
                        End Game
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </section>

            <aside className="side-column">
              {gameMode === 'ai' ? (
                <section
                  className="panel coach-panel"
                  aria-labelledby="coach-heading"
                >
                  <div className="panel-header">
                    <div>
                      <h2 id="coach-heading">Coach Commentary</h2>
                      <p className="panel-meta">
                        {coachEngineMode === 'online' && effectiveOnline
                          ? 'Stockfish + Online AI'
                          : coachStatus === 'ready'
                            ? 'Stockfish + Local WebLLM'
                            : 'Stockfish Analysis'}
                        {ttsStatus === 'ready' ? ' · Kokoro Voice On' : ''}
                      </p>
                    </div>
                  </div>

                  <div className="coach-feed" aria-live="polite">
                    {isChessRanked ? (
                      <p className="coach-hint">
                        <strong>Ranked Match:</strong> AI Coach, evaluation, and
                        Undo are paused so your win/loss record stays fair on
                        the leaderboard. Choose <strong>Practice</strong> in the
                        Hub to play with live coaching and Undo.
                      </p>
                    ) : (
                      <>
                        {isCommenting && (
                          <p className="coach-thinking">
                            Analyzing move with Stockfish + AI Coach...
                          </p>
                        )}
                        {comments.length === 0 && !isCommenting ? (
                          <p className="coach-hint">
                            Make a move as White for instant plain-English
                            coaching. Open <strong>Settings</strong> to enable
                            the local WebLLM coach or UK voice.
                          </p>
                        ) : (
                          <ul className="comment-list">
                            {comments.map((entry) => (
                              <li key={entry.id} className="comment-item">
                                <div className="comment-top">
                                  <span className="comment-move">
                                    {entry.moveLabel}
                                  </span>
                                  <span
                                    className={`quality-pill quality-${entry.quality}`}
                                  >
                                    {QUALITY_LABELS[entry.quality]}
                                  </span>
                                  <span className="comment-eval">
                                    {entry.evalLabel}
                                  </span>
                                  {entry.bestMoveLabel && (
                                    <span className="comment-best">
                                      Better: {entry.bestMoveLabel}
                                    </span>
                                  )}
                                  {ttsStatus === 'ready' && (
                                    <button
                                      type="button"
                                      className="btn-speak"
                                      onClick={() => speak(entry.text)}
                                      aria-label={`Speak comment for ${entry.moveLabel}`}
                                      title="Speak comment"
                                    >
                                      <Volume2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                                <span className="comment-text">
                                  {entry.text}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </>
                    )}
                  </div>
                </section>
              ) : (
                <section className="panel" aria-label="Online room and spectators">
                  <div className="panel-header">
                    <div>
                      <h2>
                        {onlineGame?.roomCode
                          ? `Room ${onlineGame.roomCode}`
                          : 'Online Match'}
                      </h2>
                      <p className="panel-meta">
                        Fair Play Mode · {spectators.length} spectator
                        {spectators.length === 1 ? '' : 's'}
                      </p>
                    </div>
                    {onlineGame?.roomCode && (
                      <button
                        type="button"
                        className="btn btn-accent btn-sm"
                        onClick={() => setShareOpen(true)}
                      >
                        QR / Share
                      </button>
                    )}
                  </div>

                  <div className="room-players-list">
                    <div className="room-player-row">
                      <span className="player-swatch swatch-white" />
                      <span>{onlineGame?.whiteName ?? 'White'}</span>
                    </div>
                    <div className="room-player-row">
                      <span className="player-swatch swatch-black" />
                      <span>{onlineGame?.blackName ?? 'Waiting...'}</span>
                    </div>
                  </div>

                  {spectators.length > 0 && (
                    <div className="spectators-block">
                      <span className="panel-meta">Spectators</span>
                      <div className="spectator-chips">
                        {spectators.map((spec) => (
                          <span key={spec.id} className="pill pill-muted">
                            {spec.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <p className="coach-hint">
                    Anyone with the room code or QR can watch live and tap{' '}
                    <strong>Challenge the Winner</strong> when the match ends.
                  </p>
                </section>
              )}

              <section
                className="panel history-panel"
                aria-labelledby="move-history-caption"
              >
                <div className="panel-header">
                  <h2 id="move-history-caption">Move History</h2>
                  <span className="panel-meta">
                    {activeSnapshot.history.length} plies
                  </span>
                </div>

                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="move-history-caption"
                  className="table-wrapper"
                >
                  <table className="move-table">
                    <thead>
                      <tr>
                        <th scope="col">#</th>
                        <th scope="col">White</th>
                        <th scope="col">Black</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movePairs.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="empty-history">
                            No moves yet.
                          </td>
                        </tr>
                      ) : (
                        movePairs.map((pair) => (
                          <tr key={pair.moveNumber}>
                            <th scope="row">{pair.moveNumber}.</th>
                            <td>{pair.white}</td>
                            <td>{pair.black ?? '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </aside>
          </main>
        </div>
      )}
    </>
  )
}

export default App
