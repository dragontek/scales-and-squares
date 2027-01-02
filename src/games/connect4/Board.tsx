import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, HelpCircle, Settings, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  applyConnect4Move,
  C4_COLS,
  createInitialConnect4State,
  getDropRow,
  type Connect4State,
} from './engine'
import type { Connect4Difficulty } from './ai'
import { readStorage, writeStorage } from '../../lib/storage'
import { playSoundEffect } from '../../lib/soundEffects'
import {
  getOnlineTabletopStatus,
  OnlineControlsBar,
  OnlineWaitingBanner,
  type TabletopOnlineProps,
} from '../../components/TabletopOnlineChrome'

const CONNECT4_STORAGE_KEY = 'ss-connect4-state-v1'

interface PersistedConnect4 {
  state: Connect4State
  history: Connect4State[]
  difficulty: Connect4Difficulty
  playMode: 'ai' | 'local'
}

function loadConnect4State(): PersistedConnect4 | null {
  const saved = readStorage<PersistedConnect4 | null>(
    CONNECT4_STORAGE_KEY,
    null,
  )
  if (
    !saved ||
    !saved.state ||
    !Array.isArray(saved.state.board) ||
    saved.state.board.length !== 6
  ) {
    return null
  }
  return saved
}

interface Connect4BoardProps {
  matchKind?: 'ranked' | 'practice'
  online?: TabletopOnlineProps | null
  launchConfig?: {
    difficulty: Connect4Difficulty
    playMode: 'ai' | 'local'
    startNew: boolean
    nonce: number
  } | null
  onBackToHub: () => void
  onOpenSettings: () => void
  onOpenTutorial: () => void
  onGameComplete?: (
    difficulty: Connect4Difficulty,
    outcome: 'win' | 'loss' | 'draw',
  ) => void
}

export function Connect4Board({
  matchKind = 'practice',
  online = null,
  launchConfig = null,
  onBackToHub,
  onOpenSettings,
  onOpenTutorial,
  onGameComplete,
}: Connect4BoardProps) {
  const initialSaved = useMemo(() => loadConnect4State(), [])
  const [state, setState] = useState<Connect4State>(() =>
    launchConfig?.startNew
      ? createInitialConnect4State()
      : (initialSaved?.state ?? createInitialConnect4State()),
  )
  const [history, setHistory] = useState<Connect4State[]>(() =>
    launchConfig?.startNew ? [] : (initialSaved?.history ?? []),
  )
  const [difficulty, setDifficulty] = useState<Connect4Difficulty>(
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
  const [hoverCol, setHoverCol] = useState<number | null>(null)
  const [isAiThinking, setIsAiThinking] = useState(false)
  const isRanked = !online && matchKind === 'ranked' && playMode === 'ai'
  const isMidGame = !online && history.length > 0 && !state.gameOver

  const onlineState = useMemo<Connect4State | null>(() => {
    if (!online?.game.stateJson) return null
    try {
      return JSON.parse(online.game.stateJson) as Connect4State
    } catch {
      return createInitialConnect4State()
    }
  }, [online?.game.stateJson])

  const displayState = online ? (onlineState ?? createInitialConnect4State()) : state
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
      playSoundEffect(displayState.gameOver ? 'gameover' : 'drop')
    }
  }, [displayState.gameOver, online])

  useEffect(() => {
    writeStorage<PersistedConnect4>(CONNECT4_STORAGE_KEY, {
      state,
      history: history.slice(-42),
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
      event: MessageEvent<{ id: number; col: number | null }>,
    ) => {
      if (event.data.id !== requestIdRef.current) return
      setIsAiThinking(false)
      const col = event.data.col
      if (col === null) return

      setState((prev) => {
        if (prev.gameOver || prev.turn !== 'Y') return prev
        const next = applyConnect4Move(prev, col)
        if (!next) return prev
        playSoundEffect(next.gameOver ? 'gameover' : 'drop')
        setHistory((h) => [...h, prev])
        return next
      })
    }

    return () => {
      worker.terminate()
      workerRef.current = null
    }
  }, [])

  useEffect(() => {
    if (online || playMode !== 'ai' || state.gameOver || state.turn !== 'Y') return
    const worker = workerRef.current
    if (!worker) return

    const id = ++requestIdRef.current
    setIsAiThinking(true)
    const timer = window.setTimeout(() => {
      worker.postMessage({
        id,
        board: state.board,
        player: 'Y',
        difficulty,
      })
    }, 240)

    return () => {
      window.clearTimeout(timer)
    }
  }, [difficulty, playMode, state.board, state.gameOver, state.turn])

  useEffect(() => {
    if (!state.gameOver || !isRanked || reportedRef.current) return
    reportedRef.current = true
    const outcome: 'win' | 'loss' | 'draw' =
      state.winner === 'R' ? 'win' : state.winner === 'Y' ? 'loss' : 'draw'
    onGameComplete?.(difficulty, outcome)
  }, [difficulty, isRanked, onGameComplete, state.gameOver, state.winner])

  const winningSet = useMemo(() => {
    const set = new Set<string>()
    for (const cell of displayState.winningCells) {
      set.add(`${cell.row}-${cell.col}`)
    }
    return set
  }, [displayState.winningCells])

  const canOnlineDrop = Boolean(
    online &&
      online.game.status === 'active' &&
      online.myColor &&
      online.game.turn === online.myColor &&
      !online.isBusy,
  )

  const canHumanDrop = online
    ? canOnlineDrop
    : !state.gameOver && !isAiThinking && (playMode === 'local' || state.turn === 'R')

  const handleColumnSelect = useCallback(
    (col: number) => {
      if (!canHumanDrop) return
      if (online) {
        if (getDropRow(displayState.board, col) === -1) return
        void online.onSubmitMove({ col })
        return
      }
      const next = applyConnect4Move(state, col)
      if (!next) return
      playSoundEffect(next.gameOver ? 'gameover' : 'drop')
      setHistory((prev) => [...prev, state])
      setState(next)
    },
    [canHumanDrop, displayState.board, online, state],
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

    let targetIdx = history.length - 1
    while (targetIdx > 0 && history[targetIdx].turn !== 'R') {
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
    setState(createInitialConnect4State())
  }, [])

  const statusText = online
    ? getOnlineTabletopStatus(online.game, online.myColor, 'Crimson', 'Gold')
    : state.gameOver
    ? state.winner === 'draw'
      ? 'Draw — Board is full!'
      : state.winner === 'R'
        ? playMode === 'ai'
          ? 'Four in a row — You win!'
          : 'Crimson wins!'
        : playMode === 'ai'
          ? 'Four in a row — House wins'
          : 'Gold wins!'
    : isAiThinking
      ? 'House is choosing a column...'
      : state.turn === 'R'
        ? playMode === 'ai'
          ? 'Your turn (Crimson)'
          : 'Crimson to drop'
        : 'Gold to drop'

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
            <h1>Connect Four</h1>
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
        <section className="board-column" aria-label="Connect Four board">
          <div
            className={`status-banner ${state.gameOver ? (state.winner === 'R' ? 'status-win' : state.winner === 'draw' ? 'status-draw' : 'status-loss') : 'status-neutral'}`}
            role="status"
            aria-live="polite"
          >
            <span className="status-main">
              <span className="status-dot" aria-hidden="true" />
              <span>{statusText}</span>
            </span>
            <span className="panel-meta">{displayState.moveCount} discs</span>
          </div>

          {online && <OnlineWaitingBanner online={online} />}
          {online?.error && (
            <div className="alert-error" role="alert">
              {online.error}
            </div>
          )}

          <div className="c4-wrapper">
            <div className="c4-preview-row" aria-hidden="true">
              {Array.from({ length: C4_COLS }, (_, col) => {
                const open =
                  canHumanDrop && getDropRow(displayState.board, col) !== -1
                return (
                  <div key={col} className="c4-preview-slot">
                    {open && hoverCol === col && (
                      <span
                        className={`c4-disc ${displayState.turn === 'R' ? 'c4-red' : 'c4-gold'} c4-preview-disc`}
                      />
                    )}
                  </div>
                )
              })}
            </div>

            <div className="c4-frame" role="grid" aria-label="7 by 6 Connect Four grid">
              {displayState.board.map((row, r) =>
                row.map((cell, c) => {
                  const key = `${r}-${c}`
                  const colOpen =
                    canHumanDrop && getDropRow(displayState.board, c) !== -1
                  const isWinning = winningSet.has(key)
                  const isLast =
                    displayState.lastMove?.row === r &&
                    displayState.lastMove?.col === c

                  return (
                    <button
                      key={key}
                      type="button"
                      className={`c4-slot ${hoverCol === c && colOpen ? 'c4-slot-hover' : ''}`}
                      onMouseEnter={() => setHoverCol(c)}
                      onMouseLeave={() => setHoverCol(null)}
                      onFocus={() => setHoverCol(c)}
                      onBlur={() => setHoverCol(null)}
                      onClick={() => handleColumnSelect(c)}
                      disabled={!colOpen}
                      aria-label={`Column ${c + 1}, Row ${r + 1}${cell ? (cell === 'R' ? ' Crimson' : ' Gold') : ' Empty'}`}
                    >
                      <span className="c4-hole">
                        {cell && (
                          <span
                            className={`c4-disc ${cell === 'R' ? 'c4-red' : 'c4-gold'} ${isLast ? 'c4-disc-drop' : ''} ${isWinning ? 'c4-disc-win' : ''}`}
                          />
                        )}
                      </span>
                    </button>
                  )
                }),
              )}
            </div>
          </div>

          {online ? (
            <OnlineControlsBar
              online={online}
              seat1Label="Crimson"
              seat2Label="Gold"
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
                      setDifficulty(e.target.value as Connect4Difficulty)
                    }
                    disabled={isAiThinking || isMidGame}
                    title={
                      isMidGame
                        ? 'Start a New Game to change difficulty'
                        : undefined
                    }
                    aria-label="Connect Four difficulty"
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
