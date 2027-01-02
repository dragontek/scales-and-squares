import { useEffect, useRef } from 'react'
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
  /** Probability (0–1) of playing a softer/human-like slip instead of Stockfish's top choice */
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
}: SettingsDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const sheetRef = useRef<HTMLElement | null>(null)
  const hasOpenedRef = useRef(false)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  // Track sheet visibility via IntersectionObserver so swipe, backdrop click,
  // Escape, and Close button all converge cleanly after the slide-out finishes.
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

  // Open / close synchronization with React `open` prop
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
          // Ensure initial scroll position starts at 0 (closed spacer on left)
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
          <div className="drawer-header">
            <h2 id="settings-drawer-title">Settings</h2>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={requestAnimatedClose}
              aria-label="Close settings"
              autoFocus
            >
              ✕
            </button>
          </div>

          <div className="drawer-body">
            <section className="drawer-section">
              <h3>Board &amp; Audio</h3>

              <label className="drawer-field">
                <span>Chess Difficulty</span>
                <select
                  value={difficultyId}
                  onChange={(e) => onDifficultyChange(e.target.value)}
                  disabled={isEngineThinking || difficultyLocked}
                >
                  {difficulties.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
                {difficultyLocked && (
                  <small className="panel-meta">
                    Locked during an active game. Start a New Game to change.
                  </small>
                )}
              </label>

              <label className="drawer-toggle">
                <span>Show board coordinates</span>
                <input
                  type="checkbox"
                  checked={showNotation}
                  onChange={(e) => onShowNotationChange(e.target.checked)}
                />
              </label>

              <label className="drawer-toggle">
                <span>Move sound effects</span>
                <input
                  type="checkbox"
                  checked={soundEffectsEnabled}
                  onChange={(e) => onSoundEffectsChange(e.target.checked)}
                />
              </label>

              {canPromptInstall && !isInstalled && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={onPromptInstall}
                >
                  Install Scales &amp; Squares
                </button>
              )}
            </section>

            <section className="drawer-section">
              <div className="drawer-section-header">
                <div>
                  <h3>AI Coach Engine</h3>
                  <p className="panel-meta">
                    {coachEngineMode === 'online'
                      ? 'Online Cloud Coach (via Server)'
                      : 'On-device WebGPU commentary'}
                  </p>
                </div>

                {coachEngineMode === 'local' &&
                  (coachStatus === 'ready' ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={onUnloadCoach}
                    >
                      Unload
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-accent btn-sm"
                      onClick={onLoadCoach}
                      disabled={coachStatus === 'loading'}
                    >
                      {coachStatus === 'loading' ? 'Loading...' : 'Load LLM'}
                    </button>
                  ))}
              </div>

              <label className="drawer-field">
                <span>Coach Provider</span>
                <select
                  value={coachEngineMode}
                  onChange={(e) =>
                    onCoachEngineModeChange(e.target.value as CoachEngineMode)
                  }
                >
                  <option value="local">Local On-Device (WebLLM / Stockfish)</option>
                  <option value="online" disabled={!effectiveOnline}>
                    Online AI Engine (requires Online Mode)
                  </option>
                </select>
              </label>

              {coachEngineMode === 'local' && (
                <label className="drawer-field">
                  <span>Local Model</span>
                  <select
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
                  </select>
                </label>
              )}

              {coachStatus === 'idle' && (
                <p className="coach-hint">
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

            <section className="drawer-section">
              <div className="drawer-section-header">
                <div>
                  <h3>Coach Voice</h3>
                  <p className="panel-meta">
                    {ttsEngine === 'kokoro'
                      ? `Kokoro Neural UK (${kokoroDtype === 'q4' ? '~45 MB' : '~86 MB'})`
                      : 'Instant UK System Voice (0 MB)'}
                  </p>
                </div>

                {isSpeaking && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onStopSpeaking}
                  >
                    Stop
                  </button>
                )}
              </div>

              <label className="drawer-field">
                <span>Voice Engine</span>
                <select
                  value={ttsEngine}
                  onChange={(e) =>
                    onTtsEngineChange(e.target.value as TTSEngine)
                  }
                >
                  <option value="system">Instant UK System Voice (0 MB)</option>
                  <option value="kokoro">
                    Kokoro Neural UK ({kokoroDtype === 'q4' ? '~45 MB q4' : '~86 MB q8'})
                  </option>
                </select>
              </label>

              {ttsEngine === 'kokoro' && (
                <div className="tts-actions">
                  {ttsStatus === 'ready' ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={onUnloadTTS}
                    >
                      Unload Kokoro
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={onLoadTTS}
                      disabled={ttsStatus === 'loading'}
                    >
                      {ttsStatus === 'loading'
                        ? 'Loading Kokoro...'
                        : 'Download Kokoro Voice'}
                    </button>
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
                  <label className="drawer-field">
                    <span>System Voice</span>
                    <select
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
                    </select>
                  </label>
                  <div className="tts-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={onTestVoice}
                    >
                      🔊 Test Voice
                    </button>
                  </div>
                </>
              )}

              {ttsEngine === 'kokoro' && ttsStatus === 'ready' && (
                <>
                  <label className="drawer-field">
                    <span>Kokoro Voice</span>
                    <select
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
                    </select>
                  </label>
                  <div className="tts-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={onTestVoice}
                    >
                      🔊 Test Voice
                    </button>
                  </div>
                </>
              )}

              <label className="drawer-toggle">
                <span>Auto-speak coach comments</span>
                <input
                  type="checkbox"
                  checked={autoSpeak}
                  onChange={(e) => onAutoSpeakChange(e.target.checked)}
                />
              </label>
            </section>
          </div>
        </aside>
      </div>
    </dialog>
  )
}
