import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Flag,
  Grid3X3,
  RotateCcw,
  Settings,
  Share2,
  Undo2,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  applyConnect4Move,
  C4_COLS,
  createInitialConnect4State,
  getDropRow,
  type Connect4State,
} from './engine'
import type { Connect4Difficulty } from './ai'
import { readStorage, removeStorage, writeStorage } from '../../lib/storage'
import {
  onCloudSessionUpdate,
  syncSessionToCloud,
} from '../../lib/cloudSessions'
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
  matchKind?: 'ranked' | 'practice'
  inSession?: boolean
  updatedAt?: number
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
    startNew: boolean
    nonce: number
  } | null
  onBackToHub: () => void
  onOpenSettings: () => void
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
  const [difficulty] = useState<Connect4Difficulty>(
    () =>
      launchConfig?.startNew
        ? launchConfig.difficulty
        : (initialSaved?.difficulty ?? launchConfig?.difficulty ?? 'medium'),
  )
  const [activeMatchKind] = useState<'ranked' | 'practice'>(() =>
    launchConfig?.startNew
      ? matchKind
      : (initialSaved?.matchKind ?? matchKind),
  )
  const [hoverCol, setHoverCol] = useState<number | null>(null)
  const [isAiThinking, setIsAiThinking] = useState(false)
  const isRanked = !online && activeMatchKind === 'ranked'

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
  const skipNextCloudSyncRef = useRef(false)
  const remoteHydratedRef = useRef(false)
  const endedRef = useRef(false)

  // Live-update the solo board when another device makes a move
  useEffect(() => {
    if (online) return
    return onCloudSessionUpdate('connect4', () => {
      const remote = loadConnect4State()
      requestIdRef.current += 1
      skipNextCloudSyncRef.current = true
      remoteHydratedRef.current = true
      setIsAiThinking(false)
      if (remote) {
        setState(remote.state)
        setHistory(remote.history ?? [])
      } else {
        setState(createInitialConnect4State())
        setHistory([])
      }
    })
  }, [online])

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
    if (endedRef.current) return
    const trimmedHistory = history.slice(-42)
    const active = !state.gameOver
    const payload: PersistedConnect4 = {
      state,
      history: trimmedHistory,
      difficulty,
      matchKind: activeMatchKind,
      inSession: active,
      updatedAt: Date.now(),
    }
    writeStorage<PersistedConnect4>(CONNECT4_STORAGE_KEY, payload)
    if (!online) {
      if (skipNextCloudSyncRef.current) {
        skipNextCloudSyncRef.current = false
        return
      }
      syncSessionToCloud(
        'connect4',
        active
          ? {
              state,
              history: trimmedHistory,
              difficulty,
              matchKind: activeMatchKind,
              inSession: true,
            }
          : null,
        trimmedHistory.length === 0 || state.gameOver,
      )
    }
  }, [activeMatchKind, difficulty, history, online, state])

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
    if (online || remoteHydratedRef.current || state.gameOver || state.turn !== 'Y') return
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
  }, [difficulty, state.board, state.gameOver, state.turn])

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
    : !state.gameOver && !isAiThinking && state.turn === 'R'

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
      remoteHydratedRef.current = false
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

    let targetIdx = history.length - 1
    while (targetIdx > 0 && history[targetIdx].turn !== 'R') {
      targetIdx -= 1
    }
    const previous = history[targetIdx]
    setHistory((prev) => prev.slice(0, targetIdx))
    setState(previous)
  }, [history])

  const handleNewGame = useCallback(() => {
    requestIdRef.current += 1
    remoteHydratedRef.current = false
    setIsAiThinking(false)
    reportedRef.current = false
    setHistory([])
    setState(createInitialConnect4State())
  }, [])

  const handleEndGame = useCallback(() => {
    endedRef.current = true
    requestIdRef.current += 1
    setIsAiThinking(false)
    reportedRef.current = false
    removeStorage(CONNECT4_STORAGE_KEY)
    syncSessionToCloud('connect4', null, true)
    onBackToHub()
  }, [onBackToHub])

  const statusText = online
    ? getOnlineTabletopStatus(online.game, online.myColor, 'Crimson', 'Gold')
    : state.gameOver
    ? state.winner === 'draw'
      ? 'Draw — Board is full!'
      : state.winner === 'R'
        ? 'Four in a row — You win!'
        : 'Four in a row — House wins'
    : isAiThinking
      ? 'House is choosing a column...'
      : state.turn === 'R'
        ? 'Your turn (Crimson)'
        : 'Gold to drop'

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onBackToHub}
            aria-label="Back to Tavern Hub"
            title="Back to Hub"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-primary/30 bg-primary/10 text-primary"
            aria-hidden="true"
          >
            <Grid3X3 className="h-5 w-5" />
          </div>
          <div>
            <h1>Connect Four</h1>
            <p className="subtitle">
              {online
                ? `${online.game.whiteName} vs. ${online.game.blackName ?? 'Waiting...'}`
                : `vs. House · ${difficulty}`}
            </p>
          </div>
        </div>

        <div className="header-badges">
          {online ? (
            <>
              {online.myRole === 'spectator' && (
                <Badge variant="secondary">Spectating</Badge>
              )}
              {online.game.roomCode && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={online.onShareRoom}
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                </Button>
              )}
            </>
          ) : (
            isRanked && <Badge variant="default">Ranked</Badge>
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
              <div className="action-buttons">
                {!isRanked && (
                  <Button
                    variant="secondary"
                    onClick={handleUndo}
                    disabled={history.length === 0}
                  >
                    <Undo2 className="h-4 w-4" />
                    Undo
                  </Button>
                )}
                <Button onClick={handleNewGame}>
                  <RotateCcw className="h-4 w-4" />
                  New Game
                </Button>
                <Button variant="destructive" onClick={handleEndGame}>
                  <Flag className="h-4 w-4" />
                  End Game
                </Button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
