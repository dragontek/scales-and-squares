import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Disc,
  Flag,
  RotateCcw,
  Settings,
  Share2,
  Undo2,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  applyCheckersMove,
  countCheckersPieces,
  createInitialCheckersState,
  getLegalCheckersMoves,
  type CheckersCoord,
  type CheckersMove,
  type CheckersState,
} from './engine'
import type { CheckersDifficulty } from './ai'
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

const CHECKERS_STORAGE_KEY = 'ss-checkers-state-v1'

interface PersistedCheckers {
  state: CheckersState
  history: CheckersState[]
  difficulty: CheckersDifficulty
  matchKind?: 'ranked' | 'practice'
  inSession?: boolean
  updatedAt?: number
}

function loadCheckersState(): PersistedCheckers | null {
  const saved = readStorage<PersistedCheckers | null>(
    CHECKERS_STORAGE_KEY,
    null,
  )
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

interface CheckersBoardProps {
  matchKind?: 'ranked' | 'practice'
  online?: TabletopOnlineProps | null
  launchConfig?: {
    difficulty: CheckersDifficulty
    startNew: boolean
    nonce: number
  } | null
  onBackToHub: () => void
  onOpenSettings: () => void
  onGameComplete?: (
    difficulty: CheckersDifficulty,
    outcome: 'win' | 'loss' | 'draw',
  ) => void
}

export function CheckersBoard({
  matchKind = 'practice',
  online = null,
  launchConfig = null,
  onBackToHub,
  onOpenSettings,
  onGameComplete,
}: CheckersBoardProps) {
  const initialSaved = useMemo(() => loadCheckersState(), [])
  const [state, setState] = useState<CheckersState>(() =>
    launchConfig?.startNew
      ? createInitialCheckersState()
      : (initialSaved?.state ?? createInitialCheckersState()),
  )
  const [history, setHistory] = useState<CheckersState[]>(() =>
    launchConfig?.startNew ? [] : (initialSaved?.history ?? []),
  )
  const [selected, setSelected] = useState<CheckersCoord | null>(null)
  const [difficulty] = useState<CheckersDifficulty>(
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
  const [isAiThinking, setIsAiThinking] = useState(false)
  const isRanked = !online && activeMatchKind === 'ranked'

  const onlineState = useMemo<CheckersState | null>(() => {
    if (!online?.game.stateJson) return null
    try {
      return JSON.parse(online.game.stateJson) as CheckersState
    } catch {
      return createInitialCheckersState()
    }
  }, [online?.game.stateJson])

  const displayState = online ? (onlineState ?? createInitialCheckersState()) : state
  const lastOnlineMoveRef = useRef<string | null>(null)
  const skipNextCloudSyncRef = useRef(false)
  const remoteHydratedRef = useRef(false)
  const endedRef = useRef(false)

  // Live-update the solo board when another device makes a move
  useEffect(() => {
    if (online) return
    return onCloudSessionUpdate('checkers', () => {
      const remote = loadCheckersState()
      requestIdRef.current += 1
      skipNextCloudSyncRef.current = true
      remoteHydratedRef.current = true
      setIsAiThinking(false)
      setSelected(null)
      if (remote) {
        setState(remote.state)
        setHistory(remote.history ?? [])
      } else {
        setState(createInitialCheckersState())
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
      playSoundEffect(displayState.gameOver ? 'gameover' : 'move')
    }
  }, [displayState.gameOver, online])

  useEffect(() => {
    if (endedRef.current) return
    const trimmedHistory = history.slice(-80)
    const active = !state.gameOver
    const payload: PersistedCheckers = {
      state,
      history: trimmedHistory,
      difficulty,
      matchKind: activeMatchKind,
      inSession: active,
      updatedAt: Date.now(),
    }
    writeStorage<PersistedCheckers>(CHECKERS_STORAGE_KEY, payload)
    if (!online) {
      if (skipNextCloudSyncRef.current) {
        skipNextCloudSyncRef.current = false
        return
      }
      syncSessionToCloud(
        'checkers',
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
      event: MessageEvent<{ id: number; move: CheckersMove | null }>,
    ) => {
      if (event.data.id !== requestIdRef.current) return
      setIsAiThinking(false)
      const move = event.data.move
      if (!move) return

      setState((prev) => {
        if (prev.gameOver || prev.turn !== 'B') return prev
        const next = applyCheckersMove(prev, move)
        if (!next) return prev
        playSoundEffect(
          next.gameOver
            ? 'gameover'
            : move.captures.length > 0
              ? 'capture'
              : 'move',
        )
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
    if (online || remoteHydratedRef.current || state.gameOver || state.turn !== 'B') return
    const worker = workerRef.current
    if (!worker) return

    const id = ++requestIdRef.current
    setIsAiThinking(true)
    const timer = window.setTimeout(() => {
      worker.postMessage({
        id,
        board: state.board,
        player: 'B',
        difficulty,
      })
    }, 260)

    return () => {
      window.clearTimeout(timer)
    }
  }, [difficulty, state.board, state.gameOver, state.turn])

  useEffect(() => {
    if (!state.gameOver || !isRanked || reportedRef.current) return
    reportedRef.current = true
    const outcome: 'win' | 'loss' = state.winner === 'R' ? 'win' : 'loss'
    onGameComplete?.(difficulty, outcome)
  }, [difficulty, isRanked, onGameComplete, state.gameOver, state.winner])

  const legalMoves = useMemo(
    () =>
      displayState.gameOver
        ? []
        : getLegalCheckersMoves(displayState.board, displayState.turn),
    [displayState.board, displayState.gameOver, displayState.turn],
  )

  const mustJump = legalMoves.length > 0 && legalMoves[0].captures.length > 0

  const movesForSelected = useMemo(() => {
    if (!selected) return []
    return legalMoves.filter(
      (m) => m.from.row === selected.row && m.from.col === selected.col,
    )
  }, [legalMoves, selected])

  const targetMoveMap = useMemo(() => {
    const map = new Map<string, CheckersMove>()
    for (const m of movesForSelected) {
      map.set(`${m.to.row}-${m.to.col}`, m)
    }
    return map
  }, [movesForSelected])

  const movableOrigins = useMemo(() => {
    const set = new Set<string>()
    for (const m of legalMoves) {
      set.add(`${m.from.row}-${m.from.col}`)
    }
    return set
  }, [legalMoves])

  const counts = useMemo(
    () => countCheckersPieces(displayState.board),
    [displayState.board],
  )

  const canOnlineMove = Boolean(
    online &&
      online.game.status === 'active' &&
      online.myColor &&
      online.game.turn === online.myColor &&
      !online.isBusy,
  )

  const canHumanMove = online
    ? canOnlineMove
    : !state.gameOver && !isAiThinking && state.turn === 'R'

  const handleSquareClick = useCallback(
    (row: number, col: number) => {
      if (!canHumanMove) return
      const key = `${row}-${col}`
      const targetMove = targetMoveMap.get(key)
      if (targetMove) {
        if (online) {
          setSelected(null)
          void online.onSubmitMove({ move: targetMove })
          return
        }
        remoteHydratedRef.current = false
        const next = applyCheckersMove(state, targetMove)
        if (next) {
          playSoundEffect(
            next.gameOver
              ? 'gameover'
              : targetMove.captures.length > 0
                ? 'capture'
                : 'move',
          )
          setHistory((prev) => [...prev, state])
          setState(next)
          setSelected(null)
        }
        return
      }

      if (movableOrigins.has(key)) {
        if (selected?.row === row && selected?.col === col) {
          setSelected(null)
        } else {
          setSelected({ row, col })
        }
      } else {
        setSelected(null)
      }
    },
    [canHumanMove, movableOrigins, online, selected, state, targetMoveMap],
  )

  const handleUndo = useCallback(() => {
    if (history.length === 0) return
    requestIdRef.current += 1
    setIsAiThinking(false)
    setSelected(null)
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
    setSelected(null)
    reportedRef.current = false
    setHistory([])
    setState(createInitialCheckersState())
  }, [])

  const handleEndGame = useCallback(() => {
    endedRef.current = true
    requestIdRef.current += 1
    setIsAiThinking(false)
    setSelected(null)
    reportedRef.current = false
    removeStorage(CHECKERS_STORAGE_KEY)
    syncSessionToCloud('checkers', null, true)
    onBackToHub()
  }, [onBackToHub])

  const statusText = online
    ? getOnlineTabletopStatus(online.game, online.myColor, 'Crimson', 'Ebony')
    : state.gameOver
    ? state.winner === 'R'
      ? 'Victory! Crimson wins!'
      : 'House wins!'
    : isAiThinking
      ? 'House is planning a move...'
      : `${state.turn === 'R' ? 'Your turn (Crimson)' : 'Ebony to move'}${mustJump ? ' · Jump required!' : ''}`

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
            <Disc className="h-5 w-5" />
          </div>
          <div>
            <h1>Checkers</h1>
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
        <section className="board-column" aria-label="Checkers board">
          <div
            className={`status-banner ${state.gameOver ? (state.winner === 'R' ? 'status-win' : 'status-loss') : mustJump ? 'status-check' : 'status-neutral'}`}
            role="status"
            aria-live="polite"
          >
            <span className="status-main">
              <span className="status-dot" aria-hidden="true" />
              <span>{statusText}</span>
            </span>
            <div className="disc-scoreboard" aria-label="Piece counts">
              <span className="disc-score">
                <span className="mini-disc checker-r" /> {counts.red}
              </span>
              <span className="disc-score">
                <span className="mini-disc checker-b" /> {counts.black}
              </span>
            </div>
          </div>

          {online && <OnlineWaitingBanner online={online} />}
          {online?.error && (
            <div className="alert-error" role="alert">
              {online.error}
            </div>
          )}

          <div className="checkers-board-frame">
            <div className="checkers-grid" role="grid" aria-label="8 by 8 Checkers board">
              {displayState.board.map((row, r) =>
                row.map((cell, c) => {
                  const key = `${r}-${c}`
                  const isDark = (r + c) % 2 === 1
                  const isSelected = selected?.row === r && selected?.col === c
                  const isTarget = targetMoveMap.has(key)
                  const isMovable = canHumanMove && movableOrigins.has(key)
                  const isLast =
                    (displayState.lastMove?.from.row === r &&
                      displayState.lastMove?.from.col === c) ||
                    (displayState.lastMove?.to.row === r &&
                      displayState.lastMove?.to.col === c)

                  return (
                    <button
                      key={key}
                      type="button"
                      className={`checkers-cell ${isDark ? 'checkers-dark' : 'checkers-light'} ${isSelected ? 'checkers-selected' : ''} ${isLast ? 'checkers-last' : ''} ${isTarget ? 'checkers-target' : ''}`}
                      onClick={() => handleSquareClick(r, c)}
                      disabled={!isDark || (!isMovable && !isTarget)}
                      aria-label={`Row ${r + 1} Column ${c + 1}${cell ? ` ${cell.color === 'R' ? 'Crimson' : 'Ebony'}${cell.king ? ' King' : ''}` : isTarget ? ' Legal destination' : ' Empty'}`}
                    >
                      {cell && (
                        <span
                          className={`checker-piece ${cell.color === 'R' ? 'checker-r' : 'checker-b'} ${isMovable ? 'checker-movable' : ''}`}
                        >
                          {cell.king && (
                            <span className="checker-crown" aria-hidden="true">
                              ♛
                            </span>
                          )}
                        </span>
                      )}
                      {!cell && isTarget && <span className="reversi-hint-dot" />}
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
              seat2Label="Ebony"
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
