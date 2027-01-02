import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, HelpCircle, Settings, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  applyReversiMove,
  countDiscs,
  createInitialReversiState,
  getValidMoves,
  type ReversiMove,
  type ReversiState,
} from './engine'
import type { ReversiDifficulty } from './ai'
import { readStorage, writeStorage } from '../../lib/storage'
import { playSoundEffect } from '../../lib/soundEffects'
import {
  getOnlineTabletopStatus,
  OnlineControlsBar,
  OnlineWaitingBanner,
  type TabletopOnlineProps,
} from '../../components/TabletopOnlineChrome'

const REVERSI_STORAGE_KEY = 'ss-reversi-state-v1'

interface PersistedReversi {
  state: ReversiState
  history: ReversiState[]
  difficulty: ReversiDifficulty
  playMode: 'ai' | 'local'
}

function loadReversiState(): PersistedReversi | null {
  const saved = readStorage<PersistedReversi | null>(REVERSI_STORAGE_KEY, null)
  if (
    !saved ||
    !saved.state ||
    !Array.isArray(saved.state.board) ||
    saved.state.board.length !== 8
  ) {
    return null
  }
  return saved
}

interface ReversiBoardProps {
  matchKind?: 'ranked' | 'practice'
  online?: TabletopOnlineProps | null
  launchConfig?: {
    difficulty: ReversiDifficulty
    playMode: 'ai' | 'local'
    startNew: boolean
    nonce: number
  } | null
  onBackToHub: () => void
  onOpenSettings: () => void
  onOpenTutorial: () => void
  onGameComplete?: (
    difficulty: ReversiDifficulty,
    outcome: 'win' | 'loss' | 'draw',
  ) => void
}

export function ReversiBoard({
  matchKind = 'practice',
  online = null,
  launchConfig = null,
  onBackToHub,
  onOpenSettings,
  onOpenTutorial,
  onGameComplete,
}: ReversiBoardProps) {
  const initialSaved = useMemo(() => loadReversiState(), [])
  const [state, setState] = useState<ReversiState>(() =>
    launchConfig?.startNew
      ? createInitialReversiState()
      : (initialSaved?.state ?? createInitialReversiState()),
  )
  const [history, setHistory] = useState<ReversiState[]>(() =>
    launchConfig?.startNew ? [] : (initialSaved?.history ?? []),
  )
  const [difficulty, setDifficulty] = useState<ReversiDifficulty>(
    () =>
      launchConfig?.startNew
        ? launchConfig.difficulty
        : (initialSaved?.difficulty ?? launchConfig?.difficulty ?? 'medium'),
  )
  const [playMode, setPlayMode] = useState<'ai' | 'local'>(
    () =>
      launchConfig?.startNew
        ? launchConfig.playMode
        : (initialSaved?.playMode ?? launchConfig?.playMode ?? 'ai'),
  )
  const [isAiThinking, setIsAiThinking] = useState(false)
  const isRanked = !online && matchKind === 'ranked' && playMode === 'ai'
  const isMidGame = !online && history.length > 0 && !state.gameOver

  const onlineState = useMemo<ReversiState | null>(() => {
    if (!online?.game.stateJson) return null
    try {
      return JSON.parse(online.game.stateJson) as ReversiState
    } catch {
      return createInitialReversiState()
    }
  }, [online?.game.stateJson])

  const displayState = online ? (onlineState ?? createInitialReversiState()) : state
  const lastOnlineMoveRef = useRef<string | null>(null)

  useEffect(() => {
    if (!online) {
      lastOnlineMoveRef.current = null
      return
    }
    const key = `${online.game.id}:${online.game.lastMoveAt}`
    const prev = lastOnlineMoveRef.current
    lastOnlineMoveRef.current = key
    if (prev && prev.startsWith(`${online.game.id}:`) && prev !== key) {
      playSoundEffect(displayState.gameOver ? 'gameover' : 'flip')
    }
  }, [displayState.gameOver, online])

  useEffect(() => {
    writeStorage<PersistedReversi>(REVERSI_STORAGE_KEY, {
      state,
      history: history.slice(-64),
      difficulty,
      playMode,
    })
  }, [difficulty, history, playMode, state])

  const workerRef = useRef<Worker | null>(null)
  const requestIdRef = useRef(0)
  const reportedRef = useRef(false)

  useEffect(() => {
    const worker = new Worker(new URL('./ai.worker.ts', import.meta.url), {
      type: 'module',
    })
    workerRef.current = worker

    worker.onmessage = (
      event: MessageEvent<{ id: number; move: ReversiMove | null }>,
    ) => {
      if (event.data.id !== requestIdRef.current) return
      setIsAiThinking(false)
      const move = event.data.move
      if (!move) return

      setState((prev) => {
        if (prev.gameOver || prev.turn !== 'W') return prev
        const next = applyReversiMove(prev, move.row, move.col)
        if (!next) return prev
        playSoundEffect(next.gameOver ? 'gameover' : 'flip')
        setHistory((h) => [...h, prev])
        return next
      })
    }

    return () => {
      worker.terminate()
      workerRef.current = null
    }
  }, [])

  // Trigger AI move whenever it is White's turn in vs-Computer mode
  useEffect(() => {
    if (online || playMode !== 'ai' || state.gameOver || state.turn !== 'W') return
    const worker = workerRef.current
    if (!worker) return

    const id = ++requestIdRef.current
    setIsAiThinking(true)
    const timer = window.setTimeout(() => {
      worker.postMessage({
        id,
        board: state.board,
        player: 'W',
        difficulty,
      })
    }, 260)

    return () => {
      window.clearTimeout(timer)
    }
  }, [difficulty, playMode, state.board, state.gameOver, state.turn])

  // Notify hub when a Ranked AI match completes
  useEffect(() => {
    if (!state.gameOver || !isRanked || reportedRef.current) return
    reportedRef.current = true
    const outcome: 'win' | 'loss' | 'draw' =
      state.winner === 'B' ? 'win' : state.winner === 'W' ? 'loss' : 'draw'
    onGameComplete?.(difficulty, outcome)
  }, [difficulty, isRanked, onGameComplete, state.gameOver, state.winner])

  const validMoves = useMemo(
    () =>
      displayState.gameOver
        ? []
        : getValidMoves(displayState.board, displayState.turn),
    [displayState.board, displayState.gameOver, displayState.turn],
  )

  const validMoveSet = useMemo(() => {
    const set = new Set<string>()
    for (const m of validMoves) {
      set.add(`${m.row}-${m.col}`)
    }
    return set
  }, [validMoves])

  const flippedSet = useMemo(() => {
    const set = new Set<string>()
    for (const f of displayState.lastFlips) {
      set.add(`${f.row}-${f.col}`)
    }
    return set
  }, [displayState.lastFlips])

  const counts = useMemo(
    () => countDiscs(displayState.board),
    [displayState.board],
  )

  const canOnlineMove = Boolean(
    online &&
      online.game.status === 'active' &&
      online.myColor &&
      online.game.turn === online.myColor &&
      !online.isBusy,
  )

  const handleCellClick = useCallback(
    (row: number, col: number) => {
      if (online) {
        if (!canOnlineMove) return
        if (!validMoveSet.has(`${row}-${col}`)) return
        void online.onSubmitMove({ row, col })
        return
      }
      if (state.gameOver || isAiThinking) return
      if (playMode === 'ai' && state.turn !== 'B') return

      const next = applyReversiMove(state, row, col)
      if (!next) return

      playSoundEffect(next.gameOver ? 'gameover' : 'flip')
      setHistory((prev) => [...prev, state])
      setState(next)
    },
    [canOnlineMove, isAiThinking, online, playMode, state, validMoveSet],
  )

  const handleUndo = useCallback(() => {
    if (history.length === 0) return
    requestIdRef.current += 1
    setIsAiThinking(false)
    reportedRef.current = false

    if (playMode === 'local') {
      const previous = history[history.length - 1]
      setHistory((prev) => prev.slice(0, -1))
      setState(previous)
      return
    }

    // In AI mode, pop back to the last Black (human) turn
    let targetIdx = history.length - 1
    while (targetIdx > 0 && history[targetIdx].turn !== 'B') {
      targetIdx -= 1
    }
    const previous = history[targetIdx]
    setHistory((prev) => prev.slice(0, targetIdx))
    setState(previous)
  }, [history, playMode])

  const handleNewGame = useCallback(() => {
    requestIdRef.current += 1
    setIsAiThinking(false)
    reportedRef.current = false
    setHistory([])
    setState(createInitialReversiState())
  }, [])

  const statusText = online
    ? getOnlineTabletopStatus(online.game, online.myColor, 'Black', 'White')
    : state.gameOver
    ? state.winner === 'draw'
      ? `Draw — ${counts.black} to ${counts.white}`
      : state.winner === 'B'
        ? playMode === 'ai'
          ? `Victory! Black wins ${counts.black}–${counts.white}`
          : `Black wins ${counts.black}–${counts.white}!`
        : playMode === 'ai'
          ? `House wins ${counts.white}–${counts.black}`
          : `White wins ${counts.white}–${counts.black}!`
    : isAiThinking
      ? 'House is thinking...'
      : state.passedBy
        ? `${state.passedBy === 'B' ? 'Black' : 'White'} had no moves — ${state.turn === 'B' ? 'Black' : 'White'} plays again`
        : state.turn === 'B'
          ? playMode === 'ai'
            ? 'Your turn (Black)'
            : 'Black to move'
          : 'White to move'

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <Button variant="ghost" size="sm" onClick={onBackToHub}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Hub
          </Button>
          <img
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt=""
            width={32}
            height={32}
            className="brand-icon"
          />
          <div>
            <h1>Reversi</h1>
            <p className="subtitle">
              {online
                ? `${online.game.whiteName} vs. ${online.game.blackName ?? 'Waiting...'}`
                : `Scales & Squares · ${playMode === 'ai' ? `vs. House (${difficulty})` : 'Pass & Play'}`}
            </p>
          </div>
        </div>

        <div className="header-badges">
          {online ? (
            <>
              <span className="pill pill-ok">
                {online.myRole === 'spectator'
                  ? 'Spectating'
                  : online.game.isRated
                    ? 'Rated PvP'
                    : 'Room PvP'}
              </span>
              {online.game.roomCode && (
                <Button size="sm" onClick={online.onShareRoom}>
                  <Share2 className="h-3.5 w-3.5" />
                  Share Room
                </Button>
              )}
            </>
          ) : (
            <span className={`pill ${isRanked ? 'pill-ok' : 'pill-offline'}`}>
              {playMode === 'local'
                ? '2P Local'
                : isRanked
                  ? 'Ranked'
                  : 'Practice'}
            </span>
          )}
          <Button variant="ghost" size="sm" onClick={onOpenTutorial}>
            <HelpCircle className="h-3.5 w-3.5" />
            Rules
          </Button>
          <Button variant="secondary" size="sm" onClick={onOpenSettings}>
            <Settings className="h-3.5 w-3.5" />
            Settings
          </Button>
        </div>
      </header>

      <main className="workspace tabletop-single">
        <section className="board-column" aria-label="Reversi board">
          <div
            className={`status-banner ${state.gameOver ? (state.winner === 'B' ? 'status-win' : state.winner === 'draw' ? 'status-draw' : 'status-loss') : 'status-neutral'}`}
            role="status"
            aria-live="polite"
          >
            <span className="status-main">
              <span className="status-dot" aria-hidden="true" />
              <span>{statusText}</span>
            </span>
            <div className="disc-scoreboard" aria-label="Disc counts">
              <span className="disc-score">
                <span className="mini-disc disc-b" /> {counts.black}
              </span>
              <span className="disc-score">
                <span className="mini-disc disc-w" /> {counts.white}
              </span>
            </div>
          </div>

          {online && <OnlineWaitingBanner online={online} />}
          {online?.error && (
            <div className="alert-error" role="alert">
              {online.error}
            </div>
          )}

          <div className="reversi-board-frame">
            <div className="reversi-grid" role="grid" aria-label="8 by 8 Reversi board">
              {displayState.board.map((row, r) =>
                row.map((cell, c) => {
                  const key = `${r}-${c}`
                  const isValid = online
                    ? canOnlineMove && validMoveSet.has(key)
                    : validMoveSet.has(key) &&
                      !isAiThinking &&
                      (playMode === 'local' || displayState.turn === 'B')
                  const isLast =
                    displayState.lastMove?.row === r &&
                    displayState.lastMove?.col === c
                  const isFlipped = flippedSet.has(key)

                  return (
                    <button
                      key={key}
                      type="button"
                      className={`reversi-cell ${isValid ? 'reversi-valid' : ''} ${isLast ? 'reversi-last' : ''}`}
                      onClick={() => handleCellClick(r, c)}
                      disabled={!isValid}
                      aria-label={`Row ${r + 1} Column ${c + 1}${cell ? (cell === 'B' ? ' Black disc' : ' White disc') : isValid ? ' Valid move' : ' Empty'}`}
                    >
                      {cell && (
                        <span
                          className={`reversi-disc ${cell === 'B' ? 'disc-b' : 'disc-w'} ${isFlipped ? 'disc-flipped' : ''}`}
                        />
                      )}
                      {!cell && isValid && <span className="reversi-hint-dot" />}
                    </button>
                  )
                }),
              )}
            </div>
          </div>

          {online ? (
            <OnlineControlsBar
              online={online}
              seat1Label="Black"
              seat2Label="White"
            />
          ) : (
            <div className="controls-bar">
              <div className="tabletop-selectors">
                <select
                  value={playMode}
                  onChange={(e) => {
                    setPlayMode(e.target.value as 'ai' | 'local')
                    handleNewGame()
                  }}
                  disabled={isMidGame}
                  title={
                    isMidGame
                      ? 'Start a New Game to change mode'
                      : undefined
                  }
                  aria-label="Play mode"
                >
                  <option value="ai">vs. Computer</option>
                  <option value="local">Pass &amp; Play (2P)</option>
                </select>

                {playMode === 'ai' && (
                  <select
                    value={difficulty}
                    onChange={(e) =>
                      setDifficulty(e.target.value as ReversiDifficulty)
                    }
                    disabled={isAiThinking || isMidGame}
                    title={
                      isMidGame
                        ? 'Start a New Game to change difficulty'
                        : undefined
                    }
                    aria-label="Reversi difficulty"
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                )}
              </div>

              <div className="action-buttons">
                {!isRanked && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleUndo}
                    disabled={history.length === 0}
                  >
                    Undo
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleNewGame}
                >
                  New Game
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
