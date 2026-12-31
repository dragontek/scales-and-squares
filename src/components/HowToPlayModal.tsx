import { useEffect, useRef } from 'react'
import { GAME_TUTORIALS } from '../data/gameTutorials'
import type { HubGameId } from './StartScreen'
import type { TTSStatus } from '../hooks/useKokoroTTS'

const GAME_TABS: { id: HubGameId; label: string }[] = [
  { id: 'chess', label: 'Chess' },
  { id: 'reversi', label: 'Reversi' },
  { id: 'connect4', label: 'Connect 4' },
  { id: 'checkers', label: 'Checkers' },
]

interface HowToPlayModalProps {
  open: boolean
  gameId: HubGameId
  onSelectGame: (game: HubGameId) => void
  onClose: () => void
  ttsStatus: TTSStatus
  ttsProgress: number
  ttsProgressText: string
  ttsError: string | null
  isSpeaking: boolean
  onLoadTTS: () => void
  onSpeak: (text: string) => void
  onStopSpeaking: () => void
}

export function HowToPlayModal({
  open,
  gameId,
  onSelectGame,
  onClose,
  ttsStatus,
  ttsProgress,
  ttsProgressText,
  ttsError,
  isSpeaking,
  onLoadTTS,
  onSpeak,
  onStopSpeaking,
}: HowToPlayModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const pendingReadRef = useRef(false)

  const tutorial = GAME_TUTORIALS[gameId]

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open) {
      if (!dialog.open) dialog.showModal()
    } else if (dialog.open) {
      pendingReadRef.current = false
      dialog.close()
    }
  }, [open])

  // Auto-speak if user clicked "Read Aloud" while Kokoro was loading
  useEffect(() => {
    if (open && pendingReadRef.current && ttsStatus === 'ready') {
      pendingReadRef.current = false
      onSpeak(tutorial.narration)
    }
  }, [onSpeak, open, ttsStatus, tutorial.narration])

  const handleClose = () => {
    pendingReadRef.current = false
    if (isSpeaking) onStopSpeaking()
    onClose()
  }

  const handleReadAloud = () => {
    if (isSpeaking) {
      onStopSpeaking()
      return
    }
    if (ttsStatus === 'ready') {
      onSpeak(tutorial.narration)
      return
    }
    pendingReadRef.current = true
    if (ttsStatus === 'idle' || ttsStatus === 'error') {
      onLoadTTS()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="tutorial-modal"
      aria-labelledby="tutorial-modal-title"
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          handleClose()
        }
      }}
    >
      <div className="tutorial-card">
        <div className="drawer-header">
          <h2 id="tutorial-modal-title">How to Play</h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleClose}
            aria-label="Close tutorial"
            autoFocus
          >
            ✕
          </button>
        </div>

        <div className="tutorial-body">
          <div className="leaderboard-tabs" role="tablist" aria-label="Game tutorials">
            {GAME_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={gameId === tab.id}
                className={`tab-pill ${gameId === tab.id ? 'tab-pill-active' : ''}`}
                onClick={() => {
                  if (isSpeaking) onStopSpeaking()
                  onSelectGame(tab.id)
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="tutorial-hero">
            <div>
              <h3>{tutorial.title}</h3>
              <p className="panel-meta">{tutorial.tagline}</p>
            </div>

            <button
              type="button"
              className={`btn btn-sm ${isSpeaking ? 'btn-secondary' : 'btn-primary'}`}
              onClick={handleReadAloud}
              disabled={ttsStatus === 'loading'}
            >
              {isSpeaking
                ? '⏹ Stop'
                : ttsStatus === 'loading'
                  ? 'Loading Voice...'
                  : ttsStatus === 'ready'
                    ? '🔊 Read Aloud'
                    : '🔊 Read with Kokoro'}
            </button>
          </div>

          {ttsStatus === 'loading' && (
            <div className="coach-progress" aria-live="polite">
              <progress max={1} value={ttsProgress} />
              <span>
                {Math.round(ttsProgress * 100)}% —{' '}
                {ttsProgressText || 'Loading Kokoro UK voice (~86 MB)...'}
              </span>
            </div>
          )}

          {ttsError && (
            <div className="alert-error" role="alert">
              {ttsError}
            </div>
          )}

          <div className="tutorial-goal">
            <strong>Goal:</strong> {tutorial.goal}
          </div>

          <div className="tutorial-section">
            <h4>Rules</h4>
            <ul className="tutorial-list">
              {tutorial.rules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </div>

          <div className="tutorial-section">
            <h4>Pub Tips</h4>
            <ul className="tutorial-list">
              {tutorial.tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </dialog>
  )
}
