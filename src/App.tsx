import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chess, type Color, type Move, type Square } from 'chess.js'
import {
  Chessboard,
  type ChessboardOptions,
  type PieceDropHandlerArgs,
  type SquareHandlerArgs,
} from 'react-chessboard'
import { type EngineEvaluation, useStockfish } from './hooks/useStockfish'
import { useLocalCoach } from './hooks/useLocalCoach'
import { useKokoroTTS } from './hooks/useKokoroTTS'
import { classicPieces } from './components/ClassicPieces'
import { SplashScreen } from './components/SplashScreen'
import { StartScreen } from './components/StartScreen'
import {
  type DifficultyPreset,
  SettingsDrawer,
} from './components/SettingsDrawer'
import {
  buildMoveAnalysis,
  formatEvalLabel,
  type MoveQuality,
} from './utils/chessAnalysis'
import './App.css'

const DIFFICULTIES: DifficultyPreset[] = [
  { id: 'beginner', label: 'Beginner', skillLevel: 1, depth: 3 },
  { id: 'casual', label: 'Casual', skillLevel: 5, depth: 6 },
  { id: 'intermediate', label: 'Intermediate', skillLevel: 10, depth: 10 },
  { id: 'advanced', label: 'Advanced', skillLevel: 15, depth: 12 },
  { id: 'master', label: 'Master', skillLevel: 20, depth: 14 },
]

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

function getGameStatus(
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

const INITIAL_SNAPSHOT: GameSnapshot = createSnapshot(new Chess())

function App() {
  // Keep Chess instance in a ref to preserve full move history, undo, and repetition state
  const gameRef = useRef<Chess>(new Chess())
  const gameSessionRef = useRef(0)
  const preMoveEvalRef = useRef<EngineEvaluation | null>(null)

  const [showSplash, setShowSplash] = useState(true)
  const [screen, setScreen] = useState<'start' | 'game'>('start')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [showNotation, setShowNotation] = useState(true)

  const [snapshot, setSnapshot] = useState<GameSnapshot>(INITIAL_SNAPSHOT)
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null)
  const [legalTargets, setLegalTargets] = useState<LegalTarget[]>([])
  const [difficultyId, setDifficultyId] = useState<string>('casual')
  const [evalLabel, setEvalLabel] = useState<string>('0.0')
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )

  const difficulty = useMemo(
    () => DIFFICULTIES.find((d) => d.id === difficultyId) ?? DIFFICULTIES[1],
    [difficultyId],
  )

  const {
    isReady: isEngineReady,
    isThinking: isEngineThinking,
    error: engineError,
    askForMove,
    evaluatePosition,
    stopThinking,
  } = useStockfish()

  const {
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
    status: ttsStatus,
    progress: ttsProgress,
    progressText: ttsProgressText,
    error: ttsError,
    isSpeaking,
    voice: ttsVoice,
    autoSpeak,
    setVoice: setTtsVoice,
    setAutoSpeak,
    loadTTS,
    unloadTTS,
    speak,
    stopSpeaking,
  } = useKokoroTTS()

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const syncFromGame = useCallback(() => {
    setSnapshot(createSnapshot(gameRef.current))
  }, [])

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
    if (!isEngineReady) return
    const game = gameRef.current
    if (game.turn() === 'w' && !game.isGameOver()) {
      void primePreMoveEval(game.fen(), gameSessionRef.current)
    }
  }, [isEngineReady, primePreMoveEval])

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

      const analysis = buildMoveAnalysis({
        move,
        preFen,
        postFen,
        gameAfterMove: game,
        preEval,
        postEval,
      })

      void commentOnMove(analysis).then((comment) => {
        if (comment && ttsStatus === 'ready' && autoSpeak) {
          speak(comment)
        }
      })

      if (game.isGameOver() || game.turn() !== 'b') return

      const reply = await askForMove(
        postFen,
        difficulty.skillLevel,
        difficulty.depth,
      )

      if (!reply?.bestMove || session !== gameSessionRef.current) return
      if (game.turn() !== 'b' || game.isGameOver()) return

      const from = reply.bestMove.slice(0, 2)
      const to = reply.bestMove.slice(2, 4)
      const promotion =
        reply.bestMove.length > 4 ? reply.bestMove[4] : undefined

      try {
        const blackMove = game.move({ from, to, promotion })
        if (blackMove) {
          syncFromGame()
          if (!game.isGameOver()) {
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
      difficulty.depth,
      difficulty.skillLevel,
      evaluatePosition,
      primePreMoveEval,
      speak,
      syncFromGame,
      ttsStatus,
    ],
  )

  const attemptPlayerMove = useCallback(
    (from: string, to: string): boolean => {
      const game = gameRef.current
      if (game.isGameOver() || game.turn() !== 'w' || isEngineThinking) {
        return false
      }

      const preFen = game.fen()
      const preEval = preMoveEvalRef.current

      try {
        const move = game.move({ from, to, promotion: 'q' })
        if (!move) return false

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
    [clearSelection, handleAfterPlayerMove, isEngineThinking, syncFromGame],
  )

  const handlePieceDrop = useCallback(
    ({ sourceSquare, targetSquare }: PieceDropHandlerArgs): boolean => {
      if (!targetSquare || sourceSquare === targetSquare) return false
      return attemptPlayerMove(sourceSquare, targetSquare)
    },
    [attemptPlayerMove],
  )

  const handleSquareClick = useCallback(
    ({ square }: SquareHandlerArgs) => {
      const game = gameRef.current
      if (game.isGameOver() || game.turn() !== 'w' || isEngineThinking) {
        return
      }

      const typedSquare = square as Square

      if (selectedSquare) {
        if (selectedSquare === typedSquare) {
          clearSelection()
          return
        }
        const moved = attemptPlayerMove(selectedSquare, typedSquare)
        if (moved) return
      }

      const piece = game.get(typedSquare)
      if (piece && piece.color === 'w') {
        const moves = game.moves({ square: typedSquare, verbose: true })
        setSelectedSquare(typedSquare)
        setLegalTargets(
          moves.map((m) => ({
            square: m.to,
            isCapture: Boolean(game.get(m.to)),
          })),
        )
      } else {
        clearSelection()
      }
    },
    [attemptPlayerMove, clearSelection, isEngineThinking, selectedSquare],
  )

  const handleUndo = useCallback(() => {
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
  }, [clearSelection, isEngineReady, primePreMoveEval, stopThinking, syncFromGame])

  const handleNewGame = useCallback(() => {
    const session = ++gameSessionRef.current
    preMoveEvalRef.current = null
    stopThinking()
    stopSpeaking()
    gameRef.current.reset()
    setEvalLabel('0.0')
    clearSelection()
    clearComments()
    syncFromGame()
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

  const handleStartNewGame = useCallback(() => {
    handleNewGame()
    setScreen('game')
  }, [handleNewGame])

  const handleSplashFinish = useCallback(() => {
    setShowSplash(false)
  }, [])

  const status = getGameStatus(snapshot, isEngineThinking)

  const movePairs = useMemo<MovePair[]>(() => {
    const pairs: MovePair[] = []
    for (let i = 0; i < snapshot.history.length; i += 2) {
      pairs.push({
        moveNumber: i / 2 + 1,
        white: snapshot.history[i],
        black: snapshot.history[i + 1],
      })
    }
    return pairs
  }, [snapshot.history])

  const squareStyles = useMemo<Record<string, React.CSSProperties>>(() => {
    const styles: Record<string, React.CSSProperties> = {}

    if (snapshot.lastMove) {
      styles[snapshot.lastMove.from] = {
        backgroundColor: 'rgba(246, 246, 105, 0.58)',
      }
      styles[snapshot.lastMove.to] = {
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

    if (snapshot.kingInCheckSquare) {
      styles[snapshot.kingInCheckSquare] = {
        background:
          'radial-gradient(circle, rgba(239, 68, 68, 0.85) 0%, rgba(239, 68, 68, 0.35) 75%)',
      }
    }

    return styles
  }, [
    legalTargets,
    selectedSquare,
    snapshot.kingInCheckSquare,
    snapshot.lastMove,
  ])

  const canPlayerMove =
    isEngineReady &&
    !isEngineThinking &&
    !status.isGameOver &&
    snapshot.turn === 'w'

  const boardOptions = useMemo<ChessboardOptions>(
    () => ({
      id: 'offline-chess-board',
      position: snapshot.fen,
      onPieceDrop: handlePieceDrop,
      onSquareClick: handleSquareClick,
      allowDragging: canPlayerMove,
      boardOrientation: 'white',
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
      canPlayerMove,
      handlePieceDrop,
      handleSquareClick,
      showNotation,
      snapshot.fen,
      squareStyles,
    ],
  )

  return (
    <>
      {showSplash && (
        <SplashScreen
          isEngineReady={isEngineReady}
          onFinish={handleSplashFinish}
        />
      )}

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        difficulties={DIFFICULTIES}
        difficultyId={difficultyId}
        onDifficultyChange={setDifficultyId}
        isEngineThinking={isEngineThinking}
        showNotation={showNotation}
        onShowNotationChange={setShowNotation}
        coachModelId={coachModelId}
        onCoachModelChange={setCoachModelId}
        coachStatus={coachStatus}
        coachProgress={coachProgress}
        coachProgressText={coachProgressText}
        coachError={coachError}
        supportsWebGPU={supportsWebGPU}
        onLoadCoach={() => void loadCoach()}
        onUnloadCoach={() => void unloadCoach()}
        ttsStatus={ttsStatus}
        ttsProgress={ttsProgress}
        ttsProgressText={ttsProgressText}
        ttsError={ttsError}
        isSpeaking={isSpeaking}
        ttsVoice={ttsVoice}
        autoSpeak={autoSpeak}
        onTtsVoiceChange={setTtsVoice}
        onAutoSpeakChange={setAutoSpeak}
        onLoadTTS={loadTTS}
        onUnloadTTS={unloadTTS}
        onStopSpeaking={stopSpeaking}
      />

      {screen === 'start' ? (
        <StartScreen
          hasActiveGame={snapshot.history.length > 0 && !status.isGameOver}
          isEngineReady={isEngineReady}
          isOnline={isOnline}
          difficultyLabel={difficulty.label}
          coachLoaded={coachStatus === 'ready'}
          voiceLoaded={ttsStatus === 'ready'}
          onNewGame={handleStartNewGame}
          onResumeGame={() => setScreen('game')}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      ) : (
        <div className="app-shell">
          <header className="app-header">
            <div className="brand">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setScreen('start')}
                aria-label="Back to main menu"
              >
                ← Menu
              </button>
              <img
                src={`${import.meta.env.BASE_URL}favicon.svg`}
                alt=""
                width={32}
                height={32}
                className="brand-icon"
              />
              <div>
                <h1>Chess PWA</h1>
                <p className="subtitle">vs. Stockfish · {difficulty.label}</p>
              </div>
            </div>

            <div className="header-badges" aria-label="Game controls and status">
              <span
                className={`pill ${isEngineReady ? 'pill-ok' : 'pill-warn'}`}
              >
                {engineError
                  ? 'Engine error'
                  : isEngineReady
                    ? 'Stockfish'
                    : 'Loading...'}
              </span>
              {!isOnline && <span className="pill pill-offline">Offline</span>}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSettingsOpen(true)}
                aria-controls="settings-drawer"
                aria-expanded={settingsOpen}
              >
                ⚙ Settings
              </button>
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
                <span
                  className="eval-badge"
                  title="Stockfish position evaluation (White's perspective)"
                >
                  Eval {evalLabel}
                </span>
              </div>

              {engineError && (
                <div className="alert-error" role="alert">
                  {engineError}
                </div>
              )}

              <div className="board-frame">
                <Chessboard options={boardOptions} />
              </div>

              <div className="controls-bar">
                <div className="action-buttons">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleUndo}
                    disabled={snapshot.history.length === 0}
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleNewGame}
                  >
                    New Game
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setSettingsOpen(true)}
                >
                  {difficulty.label} · ⚙ Options
                </button>
              </div>
            </section>

            <aside className="side-column">
              <section
                className="panel coach-panel"
                aria-labelledby="coach-heading"
              >
                <div className="panel-header">
                  <div>
                    <h2 id="coach-heading">Coach Commentary</h2>
                    <p className="panel-meta">
                      {coachStatus === 'ready'
                        ? 'Stockfish + Local WebLLM'
                        : 'Stockfish Analysis'}
                      {ttsStatus === 'ready' ? ' · Kokoro Voice On' : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setSettingsOpen(true)}
                  >
                    {coachStatus === 'ready' || ttsStatus === 'ready'
                      ? '⚙ Voice / LLM'
                      : '+ AI / Voice'}
                  </button>
                </div>

                <div className="coach-feed" aria-live="polite">
                  {isCommenting && (
                    <p className="coach-thinking">
                      Analyzing move with Stockfish + AI Coach...
                    </p>
                  )}
                  {comments.length === 0 && !isCommenting ? (
                    <p className="coach-hint">
                      Make a move as White for instant Stockfish move grades.
                      Open <strong>Settings</strong> to enable the local WebLLM
                      coach or Kokoro voice.
                    </p>
                  ) : (
                    <ul className="comment-list">
                      {comments.map((entry) => (
                        <li key={entry.id} className="comment-item">
                          <div className="comment-top">
                            <span className="comment-move">
                              {entry.moveSan}
                            </span>
                            <span
                              className={`quality-pill quality-${entry.quality}`}
                            >
                              {QUALITY_LABELS[entry.quality]}
                            </span>
                            <span className="comment-eval">
                              {entry.evalLabel}
                            </span>
                            {entry.bestMoveSan && (
                              <span className="comment-best">
                                Best: {entry.bestMoveSan}
                              </span>
                            )}
                            {ttsStatus === 'ready' && (
                              <button
                                type="button"
                                className="btn-speak"
                                onClick={() => speak(entry.text)}
                                aria-label={`Speak comment for ${entry.moveSan}`}
                                title="Speak comment"
                              >
                                🔊
                              </button>
                            )}
                          </div>
                          <span className="comment-text">{entry.text}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              <section
                className="panel history-panel"
                aria-labelledby="move-history-caption"
              >
                <div className="panel-header">
                  <h2 id="move-history-caption">Move History</h2>
                  <span className="panel-meta">
                    {snapshot.history.length} plies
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
                            No moves yet. Drag or tap a White piece to begin.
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
