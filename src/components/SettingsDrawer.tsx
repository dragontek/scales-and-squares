import { useEffect, useRef } from 'react'
import {
  BookOpen,
  Brain,
  Download,
  SlidersHorizontal,
  Square,
  Volume2,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import {
  COACH_MODELS,
  type CoachEngineMode,
  type CoachStatus,
} from '../hooks/useLocalCoach'
import {
  KOKORO_VOICES,
  type KokoroVoiceId,
  type SystemVoiceOption,
  type TTSEngine,
  type TTSStatus,
} from '../hooks/useKokoroTTS'

export interface DifficultyPreset {
  id: string
  label: string
  skillLevel: number
  depth: number
  blunderRate?: number
}

interface SettingsDrawerProps {
  open: boolean
  onClose: () => void
  difficulties: DifficultyPreset[]
  difficultyId: string
  difficultyLocked: boolean
  onDifficultyChange: (id: string) => void
  isEngineThinking: boolean
  showNotation: boolean
  onShowNotationChange: (show: boolean) => void
  soundEffectsEnabled: boolean
  onSoundEffectsChange: (enabled: boolean) => void
  effectiveOnline: boolean
  coachEngineMode: CoachEngineMode
  onCoachEngineModeChange: (mode: CoachEngineMode) => void
  coachModelId: string
  onCoachModelChange: (id: string) => void
  coachStatus: CoachStatus
  coachProgress: number
  coachProgressText: string
  coachError: string | null
  supportsWebGPU: boolean
  onLoadCoach: () => void
  onUnloadCoach: () => void
  ttsEngine: TTSEngine
  onTtsEngineChange: (engine: TTSEngine) => void
  kokoroDtype: 'q4' | 'q8'
  ttsStatus: TTSStatus
  ttsProgress: number
  ttsProgressText: string
  ttsError: string | null
  isSpeaking: boolean
  ttsVoice: KokoroVoiceId
  systemVoices: SystemVoiceOption[]
  systemVoiceUri: string
  autoSpeak: boolean
  onTtsVoiceChange: (voice: KokoroVoiceId) => void
  onSystemVoiceChange: (uri: string) => void
  onTestVoice: () => void
  onAutoSpeakChange: (enabled: boolean) => void
  onLoadTTS: () => void
  onUnloadTTS: () => void
  onStopSpeaking: () => void
  canPromptInstall: boolean
  isInstalled: boolean
  onPromptInstall: () => void
  onOpenRules?: () => void
}

export function SettingsDrawer({
  open,
  onClose,
  difficulties,
  difficultyId,
  difficultyLocked,
  onDifficultyChange,
  isEngineThinking,
  showNotation,
  onShowNotationChange,
  soundEffectsEnabled,
  onSoundEffectsChange,
  effectiveOnline,
  coachEngineMode,
  onCoachEngineModeChange,
  coachModelId,
  onCoachModelChange,
  coachStatus,
  coachProgress,
  coachProgressText,
  coachError,
  supportsWebGPU,
  onLoadCoach,
  onUnloadCoach,
  ttsEngine,
  onTtsEngineChange,
  kokoroDtype,
  ttsStatus,
  ttsProgress,
  ttsProgressText,
  ttsError,
  isSpeaking,
  ttsVoice,
  systemVoices,
  systemVoiceUri,
  autoSpeak,
  onTtsVoiceChange,
  onSystemVoiceChange,
  onTestVoice,
  onAutoSpeakChange,
  onLoadTTS,
  onUnloadTTS,
  onStopSpeaking,
  canPromptInstall,
  isInstalled,
  onPromptInstall,
  onOpenRules,
}: SettingsDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const sheetRef = useRef<HTMLElement | null>(null)
  const hasOpenedRef = useRef(false)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const dialog = dialogRef.current
    const scroller = scrollerRef.current
    const sheet = sheetRef.current
    if (!dialog || !scroller || !sheet) return

    const supportsScrollTimeline = CSS.supports('animation-timeline: scroll()')
    const handleScroll = () => {
      if (supportsScrollTimeline) return
      const width = sheet.offsetWidth || 1
      const ratio = Math.max(0, Math.min(1, scroller.scrollLeft / width))
      dialog.style.setProperty('--drawer-backdrop', String(ratio))
    }

    if (!supportsScrollTimeline) {
      scroller.addEventListener('scroll', handleScroll, { passive: true })
    }

    const visibleThreshold = 1 / Math.max(window.innerWidth, 320)
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1]
        if (!entry) return
        if (entry.intersectionRatio >= 0.99) {
          hasOpenedRef.current = true
        } else if (
          hasOpenedRef.current &&
          entry.intersectionRatio < visibleThreshold
        ) {
          hasOpenedRef.current = false
          if (dialog.open) {
            dialog.close()
          }
          onCloseRef.current()
        }
      },
      { root: dialog, threshold: [visibleThreshold, 0.99] },
    )

    observer.observe(sheet)

    return () => {
      observer.disconnect()
      if (!supportsScrollTimeline) {
        scroller.removeEventListener('scroll', handleScroll)
      }
    }
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    const scroller = scrollerRef.current
    const sheet = sheetRef.current
    if (!dialog || !scroller || !sheet) return

    let cancelled = false

    if (open) {
      if (!dialog.open) {
        hasOpenedRef.current = false
        dialog.showModal()

        const animateOpen = async () => {
          scroller.scrollTo({ left: 0, behavior: 'instant' })
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          )
          if (cancelled) return
          scroller.scrollTo({ left: sheet.offsetWidth, behavior: 'auto' })
        }
        void animateOpen()
      }
    } else if (dialog.open) {
      scroller.scrollTo({ left: 0, behavior: 'auto' })
    }

    return () => {
      cancelled = true
    }
  }, [open])

  const requestAnimatedClose = () => {
    const scroller = scrollerRef.current
    const dialog = dialogRef.current
    if (!scroller || !dialog) {
      onClose()
      return
    }
    if (!hasOpenedRef.current) {
      if (dialog.open) dialog.close()
      onClose()
      return
    }
    scroller.scrollTo({ left: 0, behavior: 'auto' })
  }

  return (
    <dialog
      ref={dialogRef}
      id="settings-drawer"
      className="settings-drawer"
      aria-labelledby="settings-drawer-title"
      onClick={(e) => {
        if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
          requestAnimatedClose()
        }
      }}
      onCancel={(e) => {
        if (e.cancelable) {
          e.preventDefault()
          requestAnimatedClose()
        }
      }}
    >
      <div ref={scrollerRef} className="drawer-scroller">
        <aside ref={sheetRef} className="drawer-sheet">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-primary" />
              <h1
                id="settings-drawer-title"
                className="font-serif text-lg font-semibold text-foreground"
              >
                Settings
              </h1>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={requestAnimatedClose}
              aria-label="Close settings"
              autoFocus
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex flex-col gap-5 overflow-y-auto p-5">
            {/* Board & Audio */}
            <section className="flex flex-col gap-3.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-primary">
                Board &amp; Audio
              </h2>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Chess Difficulty
                </span>
                <Select
                  value={difficultyId}
                  onChange={(e) => onDifficultyChange(e.target.value)}
                  disabled={isEngineThinking || difficultyLocked}
                >
                  {difficulties.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </Select>
                {difficultyLocked && (
                  <small className="text-xs text-muted-foreground">
                    Locked during an active game. Start a New Game to change.
                  </small>
                )}
              </label>

              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-foreground">
                  Show board coordinates
                </span>
                <Switch
                  checked={showNotation}
                  onCheckedChange={onShowNotationChange}
                  aria-label="Show board coordinates"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-foreground">
                  Move sound effects
                </span>
                <Switch
                  checked={soundEffectsEnabled}
                  onCheckedChange={onSoundEffectsChange}
                  aria-label="Move sound effects"
                />
              </div>

              {canPromptInstall && !isInstalled && (
                <Button onClick={onPromptInstall} className="w-full">
                  <Download className="h-4 w-4" />
                  Install Scales &amp; Squares
                </Button>
              )}
            </section>

            <Separator />

            {/* AI Coach Engine */}
            <section className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
                    <Brain className="h-3.5 w-3.5" />
                    AI Coach Engine
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {coachEngineMode === 'online'
                      ? 'Online Cloud Coach (via Server)'
                      : 'On-device WebGPU commentary'}
                  </p>
                </div>

                {coachEngineMode === 'local' &&
                  (coachStatus === 'ready' ? (
                    <Button variant="ghost" size="xs" onClick={onUnloadCoach}>
                      Unload
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={onLoadCoach}
                      disabled={coachStatus === 'loading'}
                    >
                      {coachStatus === 'loading' ? 'Loading...' : 'Load Model'}
                    </Button>
                  ))}
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Coach Engine
                </span>
                <Select
                  value={coachEngineMode}
                  onChange={(e) =>
                    onCoachEngineModeChange(e.target.value as CoachEngineMode)
                  }
                >
                  <option value="local">Local WebGPU AI (Offline)</option>
                  <option value="online" disabled={!effectiveOnline}>
                    Online Cloud AI
                    {effectiveOnline ? '' : ' (Sign in for Online Mode)'}
                  </option>
                </Select>
              </label>

              {coachEngineMode === 'local' && (
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">
                    Local Model
                  </span>
                  <Select
                    value={coachModelId}
                    onChange={(e) => onCoachModelChange(e.target.value)}
                    disabled={
                      coachStatus === 'loading' || coachStatus === 'ready'
                    }
                  >
                    {COACH_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </Select>
                </label>
              )}

              {coachStatus === 'idle' && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Stockfish move grades always run locally. Load a WebGPU LLM
                  for natural-language coaching grounded in Stockfish&apos;s
                  evaluation.
                  {!supportsWebGPU &&
                    ' (WebGPU was not detected in this browser.)'}
                </p>
              )}

              {coachStatus === 'loading' && (
                <div className="coach-progress" aria-live="polite">
                  <progress max={1} value={coachProgress} />
                  <span>
                    {Math.round(coachProgress * 100)}% —{' '}
                    {coachProgressText || 'Initializing WebLLM...'}
                  </span>
                </div>
              )}

              {coachError && (
                <div className="alert-error" role="alert">
                  {coachError}
                </div>
              )}
            </section>

            <Separator />

            {/* Coach Voice */}
            <section className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
                    <Volume2 className="h-3.5 w-3.5" />
                    Coach Voice
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {ttsEngine === 'kokoro'
                      ? `Kokoro Neural UK (${kokoroDtype === 'q4' ? '~45 MB' : '~86 MB'})`
                      : 'Instant UK System Voice (0 MB)'}
                  </p>
                </div>

                {isSpeaking && (
                  <Button variant="secondary" size="xs" onClick={onStopSpeaking}>
                    <Square className="h-3 w-3" />
                    Stop
                  </Button>
                )}
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Voice Engine
                </span>
                <Select
                  value={ttsEngine}
                  onChange={(e) =>
                    onTtsEngineChange(e.target.value as TTSEngine)
                  }
                >
                  <option value="system">Instant UK System Voice (0 MB)</option>
                  <option value="kokoro">
                    Kokoro Neural UK (
                    {kokoroDtype === 'q4' ? '~45 MB q4' : '~86 MB q8'})
                  </option>
                </Select>
              </label>

              {ttsEngine === 'kokoro' && (
                <div className="flex gap-2">
                  {ttsStatus === 'ready' ? (
                    <Button variant="ghost" size="sm" onClick={onUnloadTTS}>
                      Unload Kokoro
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={onLoadTTS}
                      disabled={ttsStatus === 'loading'}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {ttsStatus === 'loading'
                        ? 'Loading Kokoro...'
                        : 'Download Kokoro Voice'}
                    </Button>
                  )}
                </div>
              )}

              {ttsStatus === 'loading' && (
                <div className="coach-progress" aria-live="polite">
                  <progress max={1} value={ttsProgress} />
                  <span>
                    {Math.round(ttsProgress * 100)}% —{' '}
                    {ttsProgressText || 'Loading Kokoro TTS...'}
                  </span>
                </div>
              )}

              {ttsError && (
                <div className="alert-error" role="alert">
                  {ttsError}
                </div>
              )}

              {ttsEngine === 'system' && (
                <>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-muted-foreground">
                      System Voice
                    </span>
                    <Select
                      value={systemVoiceUri}
                      onChange={(e) => onSystemVoiceChange(e.target.value)}
                    >
                      <option value="">Auto (Best UK Voice)</option>
                      {systemVoices.some((v) => v.isUK) && (
                        <optgroup label="British English (UK)">
                          {systemVoices
                            .filter((v) => v.isUK)
                            .map((v) => (
                              <option key={v.uri} value={v.uri}>
                                {v.name}
                              </option>
                            ))}
                        </optgroup>
                      )}
                      {systemVoices.some((v) => !v.isUK) && (
                        <optgroup label="Other English Voices">
                          {systemVoices
                            .filter((v) => !v.isUK)
                            .map((v) => (
                              <option key={v.uri} value={v.uri}>
                                {v.name} ({v.lang})
                              </option>
                            ))}
                        </optgroup>
                      )}
                    </Select>
                  </label>
                  <div>
                    <Button variant="secondary" size="sm" onClick={onTestVoice}>
                      <Volume2 className="h-3.5 w-3.5" />
                      Test Voice
                    </Button>
                  </div>
                </>
              )}

              {ttsEngine === 'kokoro' && ttsStatus === 'ready' && (
                <>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-muted-foreground">
                      Kokoro Voice
                    </span>
                    <Select
                      value={ttsVoice}
                      onChange={(e) =>
                        onTtsVoiceChange(e.target.value as KokoroVoiceId)
                      }
                    >
                      {KOKORO_VOICES.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <div>
                    <Button variant="secondary" size="sm" onClick={onTestVoice}>
                      <Volume2 className="h-3.5 w-3.5" />
                      Test Voice
                    </Button>
                  </div>
                </>
              )}

              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-foreground">
                  Auto-speak coach comments
                </span>
                <Switch
                  checked={autoSpeak}
                  onCheckedChange={onAutoSpeakChange}
                  aria-label="Auto-speak coach comments"
                />
              </div>
            </section>

            {onOpenRules && (
              <>
                <Separator />
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={onOpenRules}
                >
                  <BookOpen className="h-4 w-4 text-primary" />
                  How to Play / Game Rules
                </Button>
              </>
            )}
          </div>
        </aside>
      </div>
    </dialog>
  )
}
