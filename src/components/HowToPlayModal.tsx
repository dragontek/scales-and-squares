import { useId } from 'react'
import { BookOpen, Square, Volume2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TavernDialog } from '@/components/ui/dialog'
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
  ttsEngine: 'system' | 'kokoro'
  ttsStatus: TTSStatus
  ttsProgress: number
  ttsProgressText: string
  ttsError: string | null
  isSpeaking: boolean
  isSynthesizing: boolean
  onSpeak: (text: string) => void
  onStopSpeaking: () => void
}

export function HowToPlayModal({
  open,
  gameId,
  onSelectGame,
  onClose,
  ttsEngine,
  ttsStatus,
  ttsProgress,
  ttsProgressText,
  ttsError,
  isSpeaking,
  isSynthesizing,
  onSpeak,
  onStopSpeaking,
}: HowToPlayModalProps) {
  const titleId = useId()
  const tutorial = GAME_TUTORIALS[gameId]

  const handleClose = () => {
    if (isSpeaking) onStopSpeaking()
    onClose()
  }

  const handleReadAloud = () => {
    if (isSpeaking) {
      onStopSpeaking()
      return
    }
    onSpeak(tutorial.narration)
  }

  return (
    <TavernDialog
      open={open}
      onClose={handleClose}
      ariaLabelledBy={titleId}
      className="w-[calc(100%-2rem)] max-w-[520px]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
          <h1
            id={titleId}
            className="font-serif text-lg font-semibold text-foreground"
          >
            How to Play
          </h1>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={handleClose}
          aria-label="Close tutorial"
          autoFocus
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div
        className="leaderboard-tabs"
        role="tablist"
        aria-label="Game tutorials"
      >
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

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-base font-semibold text-foreground">
            {tutorial.title}
          </h2>
          <p className="text-xs text-muted-foreground">{tutorial.tagline}</p>
        </div>

        <Button
          variant={isSpeaking ? 'secondary' : 'default'}
          size="sm"
          onClick={handleReadAloud}
        >
          {isSynthesizing ? (
            'Synthesizing...'
          ) : isSpeaking ? (
            <>
              <Square className="h-3.5 w-3.5" />
              Stop
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5" />
              {ttsEngine === 'kokoro' && ttsStatus === 'ready'
                ? 'Read (Kokoro UK)'
                : 'Read Aloud (UK)'}
            </>
          )}
        </Button>
      </div>

      {ttsStatus === 'loading' && (
        <div className="coach-progress" aria-live="polite">
          <progress max={1} value={ttsProgress} />
          <span>
            {Math.round(ttsProgress * 100)}% —{' '}
            {ttsProgressText || 'Loading Kokoro UK voice...'}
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
    </TavernDialog>
  )
}
