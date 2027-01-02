import { useCallback, useEffect, useRef, useState } from 'react'
import { unlockSoundEffects } from '../lib/soundEffects'

export type TTSStatus = 'idle' | 'loading' | 'ready' | 'error'
export type TTSEngine = 'system' | 'kokoro'

export type KokoroVoiceId =
  | 'bm_george'
  | 'bf_emma'
  | 'bm_daniel'
  | 'bf_alice'
  | 'bm_fable'
  | 'bm_lewis'
  | 'bf_isabella'
  | 'bf_lily'
  | 'af_heart'
  | 'am_michael'

export interface KokoroVoiceOption {
  id: KokoroVoiceId
  label: string
}

export interface SystemVoiceOption {
  uri: string
  name: string
  lang: string
  isUK: boolean
}

const SYSTEM_VOICE_STORAGE_KEY = 'ss-system-voice-uri-v1'

function readSavedSystemVoiceUri(): string {
  try {
    return localStorage.getItem(SYSTEM_VOICE_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

function listEnglishSystemVoices(): SystemVoiceOption[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return []
  }
  const voices = window.speechSynthesis.getVoices()
  if (!voices.length) return []

  const seen = new Set<string>()
  const english: SystemVoiceOption[] = []
  for (const v of voices) {
    const langNorm = v.lang.toLowerCase().replace('_', '-')
    if (!langNorm.startsWith('en')) continue
    const uri = v.voiceURI || `${v.name}::${v.lang}`
    if (seen.has(uri)) continue
    seen.add(uri)
    english.push({
      uri,
      name: v.name,
      lang: v.lang,
      isUK: langNorm.startsWith('en-gb'),
    })
  }

  english.sort((a, b) => {
    if (a.isUK !== b.isUK) return a.isUK ? -1 : 1
    return a.name.localeCompare(b.name)
  })
  return english
}

export const KOKORO_VOICES: KokoroVoiceOption[] = [
  { id: 'bm_george', label: 'George (UK Male)' },
  { id: 'bf_emma', label: 'Emma (UK Female)' },
  { id: 'bm_daniel', label: 'Daniel (UK Male)' },
  { id: 'bf_alice', label: 'Alice (UK Female)' },
  { id: 'bm_fable', label: 'Fable (UK Male)' },
  { id: 'bm_lewis', label: 'Lewis (UK Male)' },
  { id: 'bf_isabella', label: 'Isabella (UK Female)' },
  { id: 'bf_lily', label: 'Lily (UK Female)' },
  { id: 'af_heart', label: 'Heart (US Female)' },
  { id: 'am_michael', label: 'Michael (US Male)' },
]

type WorkerMessage =
  | { type: 'progress'; progress: number; text: string }
  | { type: 'ready' }
  | { type: 'audio'; id: number; blob: Blob }
  | { type: 'error'; id?: number; message: string }

function createAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  return Ctx ? new Ctx() : null
}

function isMobileOrIPad(): boolean {
  if (typeof navigator === 'undefined') return false
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return true
  // iPadOS 13+ reports Macintosh in userAgent; detect via touch points
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
}

function pickBritishSystemVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null
  }
  const voices = window.speechSynthesis.getVoices()
  if (!voices.length) return null

  const ukVoices = voices.filter((v) =>
    v.lang.toLowerCase().replace('_', '-').startsWith('en-gb'),
  )
  const preferredNames = ['daniel', 'arthur', 'martha', 'serena', 'google uk']
  for (const hint of preferredNames) {
    const match = ukVoices.find((v) => v.name.toLowerCase().includes(hint))
    if (match) return match
  }
  return ukVoices[0] ?? voices.find((v) => v.lang.startsWith('en')) ?? null
}

export function useKokoroTTS() {
  const workerRef = useRef<Worker | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null)
  const fallbackAudioRef = useRef<HTMLAudioElement | null>(null)
  const fallbackUrlRef = useRef<string | null>(null)
  const speechTimerRef = useRef<number | null>(null)
  const speechPrimedRef = useRef(false)
  const requestIdRef = useRef(0)

  const [engine, setEngine] = useState<TTSEngine>('system')
  const [status, setStatus] = useState<TTSStatus>('idle')
  const [progress, setProgress] = useState(0)
  const [progressText, setProgressText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [isSynthesizing, setIsSynthesizing] = useState(false)
  const [voice, setVoice] = useState<KokoroVoiceId>('bm_george')
  const [systemVoices, setSystemVoices] = useState<SystemVoiceOption[]>(() =>
    listEnglishSystemVoices(),
  )
  const [systemVoiceUri, setSystemVoiceUriState] = useState<string>(() =>
    readSavedSystemVoiceUri(),
  )
  const [autoSpeak, setAutoSpeak] = useState(false)

  const setSystemVoiceUri = useCallback((uri: string) => {
    setSystemVoiceUriState(uri)
    try {
      localStorage.setItem(SYSTEM_VOICE_STORAGE_KEY, uri)
    } catch {
      // Ignore storage quota errors
    }
  }, [])

  const supportsSystemSpeech =
    typeof window !== 'undefined' && 'speechSynthesis' in window
  const kokoroDtype: 'q4' | 'q8' = isMobileOrIPad() ? 'q4' : 'q8'

  // Prime system voice list and react when browsers populate getVoices() asynchronously
  useEffect(() => {
    if (!supportsSystemSpeech) return
    const refresh = () => {
      setSystemVoices(listEnglishSystemVoices())
    }
    refresh()
    window.speechSynthesis.addEventListener?.('voiceschanged', refresh)
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', refresh)
    }
  }, [supportsSystemSpeech])

  // Must be called synchronously inside a user tap/click so iOS/iPadOS Safari & Android PWAs
  // unlock audio playback for subsequent async SFX, Web Speech, and Kokoro synthesis.
  const unlockAudio = useCallback(() => {
    unlockSoundEffects()
    try {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = createAudioContext()
      }
      const ctx = audioCtxRef.current
      if (ctx) {
        if (ctx.state !== 'running') {
          void ctx.resume().catch(() => {})
        }

        const silentBuffer = ctx.createBuffer(1, 1, 22050)
        const src = ctx.createBufferSource()
        src.buffer = silentBuffer
        src.connect(ctx.destination)
        src.start(0)
      }
    } catch {
      // Ignore unlock errors; HTMLAudio fallback will still be attempted
    }

    // Prime Web Speech API on iOS/iPadOS Safari inside the user gesture
    if (
      supportsSystemSpeech &&
      !speechPrimedRef.current &&
      !window.speechSynthesis.speaking
    ) {
      speechPrimedRef.current = true
      try {
        const primer = new SpeechSynthesisUtterance('')
        primer.volume = 0
        window.speechSynthesis.speak(primer)
      } catch {
        // Ignore primer errors
      }
    }
  }, [supportsSystemSpeech])

  const stopAudioPlayback = useCallback((skipSpeechCancel = false) => {
    if (speechTimerRef.current !== null) {
      window.clearTimeout(speechTimerRef.current)
      speechTimerRef.current = null
    }
    if (
      !skipSpeechCancel &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      (window.speechSynthesis.speaking || window.speechSynthesis.pending)
    ) {
      window.speechSynthesis.cancel()
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.onended = null
        sourceNodeRef.current.stop()
        sourceNodeRef.current.disconnect()
      } catch {
        // Ignore if already stopped
      }
      sourceNodeRef.current = null
    }
    if (fallbackAudioRef.current) {
      fallbackAudioRef.current.pause()
      fallbackAudioRef.current.currentTime = 0
      fallbackAudioRef.current = null
    }
    if (fallbackUrlRef.current) {
      URL.revokeObjectURL(fallbackUrlRef.current)
      fallbackUrlRef.current = null
    }
    setIsSynthesizing(false)
    setIsSpeaking(false)
  }, [])

  const playBlob = useCallback(
    async (blob: Blob, id: number) => {
      if (id !== requestIdRef.current) return
      stopAudioPlayback()
      setIsSpeaking(true)

      const ctx = audioCtxRef.current
      if (ctx && ctx.state !== 'closed') {
        try {
          if (ctx.state !== 'running') {
            await ctx.resume()
          }
          const arrayBuf = await blob.arrayBuffer()
          if (id !== requestIdRef.current) return
          const decoded = await ctx.decodeAudioData(arrayBuf.slice(0))
          if (id !== requestIdRef.current) return

          const source = ctx.createBufferSource()
          source.buffer = decoded
          source.connect(ctx.destination)
          sourceNodeRef.current = source
          source.onended = () => {
            if (sourceNodeRef.current === source) {
              sourceNodeRef.current = null
              setIsSpeaking(false)
            }
          }
          source.start(0)
          return
        } catch {
          // Fall back to HTMLAudioElement below
        }
      }

      const url = URL.createObjectURL(blob)
      fallbackUrlRef.current = url
      const audio = new Audio(url)
      fallbackAudioRef.current = audio

      audio.onended = () => {
        stopAudioPlayback()
      }
      audio.onerror = () => {
        stopAudioPlayback()
        setError('Audio playback failed in this browser.')
      }

      try {
        await audio.play()
      } catch {
        stopAudioPlayback()
        setError(
          'Mobile browser blocked audio. Tap the speaker button again to play.',
        )
      }
    },
    [stopAudioPlayback],
  )

  const cleanup = useCallback(() => {
    requestIdRef.current += 1
    stopAudioPlayback()
    if (workerRef.current) {
      workerRef.current.terminate()
      workerRef.current = null
    }
  }, [stopAudioPlayback])

  useEffect(() => {
    return () => {
      cleanup()
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close()
      }
    }
  }, [cleanup])

  const loadTTS = useCallback(() => {
    unlockAudio()
    if (status === 'loading' || status === 'ready') return

    setEngine('kokoro')
    setStatus('loading')
    setError(null)
    setProgress(0)
    setProgressText(`Starting Kokoro TTS (${kokoroDtype})...`)

    const worker = new Worker(
      new URL('../workers/tts.worker.ts', import.meta.url),
      { type: 'module' },
    )
    workerRef.current = worker

    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const msg = event.data

      if (msg.type === 'progress') {
        setProgress(msg.progress)
        setProgressText(msg.text)
        return
      }

      if (msg.type === 'ready') {
        setStatus('ready')
        setEngine('kokoro')
        setAutoSpeak(true)
        setProgress(1)
        setProgressText('Kokoro TTS ready (cached for offline use).')
        return
      }

      if (msg.type === 'audio') {
        setIsSynthesizing(false)
        void playBlob(msg.blob, msg.id)
        return
      }

      if (msg.type === 'error') {
        if (msg.id === undefined) {
          cleanup()
          setStatus('error')
          setError(msg.message)
        } else if (msg.id === requestIdRef.current) {
          setIsSynthesizing(false)
          setIsSpeaking(false)
          setError(msg.message)
        }
      }
    }

    worker.onerror = (event: ErrorEvent) => {
      cleanup()
      setStatus('error')
      setError(event.message || 'Kokoro TTS worker crashed.')
    }

    worker.postMessage({ type: 'load', dtype: kokoroDtype })
  }, [cleanup, kokoroDtype, playBlob, status, unlockAudio])

  const unloadTTS = useCallback(() => {
    cleanup()
    setStatus('idle')
    setEngine('system')
    setProgress(0)
    setProgressText('')
    setError(null)
  }, [cleanup])

  const stopSpeaking = useCallback(() => {
    requestIdRef.current += 1
    stopAudioPlayback()
  }, [stopAudioPlayback])

  const speak = useCallback(
    (text: string) => {
      unlockAudio()
      const trimmed = text.trim()
      if (!trimmed) return

      const wasSpeakingSystem =
        supportsSystemSpeech &&
        (window.speechSynthesis.speaking || window.speechSynthesis.pending)

      stopAudioPlayback(!wasSpeakingSystem)
      setError(null)
      const id = ++requestIdRef.current

      // Use Kokoro neural voice when selected & loaded
      if (engine === 'kokoro' && workerRef.current && status === 'ready') {
        setIsSynthesizing(true)
        setIsSpeaking(true)
        workerRef.current.postMessage({
          type: 'speak',
          id,
          text: trimmed,
          voice,
        })
        return
      }

      // Instant zero-download UK system voice via Web Speech API
      if (!supportsSystemSpeech) {
        setError(
          'System speech is unavailable in this browser. Load Kokoro Neural Voice in Settings instead.',
        )
        return
      }

      const startUtterance = () => {
        if (id !== requestIdRef.current) return
        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume()
          }
          const utterance = new SpeechSynthesisUtterance(trimmed)
          utterance.rate = 0.98
          const allVoices = window.speechSynthesis.getVoices()
          const selectedVoice = systemVoiceUri
            ? allVoices.find(
                (v) =>
                  (v.voiceURI || `${v.name}::${v.lang}`) === systemVoiceUri,
              ) ?? null
            : null
          const chosenVoice = selectedVoice ?? pickBritishSystemVoice()
          if (chosenVoice) {
            utterance.voice = chosenVoice
            utterance.lang = chosenVoice.lang || 'en-GB'
          } else {
            utterance.lang = 'en-GB'
          }
          utterance.onend = () => {
            if (id === requestIdRef.current) setIsSpeaking(false)
          }
          utterance.onerror = () => {
            if (id === requestIdRef.current) setIsSpeaking(false)
          }
          setIsSpeaking(true)
          window.speechSynthesis.speak(utterance)
        } catch {
          setIsSpeaking(false)
          setError('Could not start browser speech playback.')
        }
      }

      // On iOS/iPadOS Safari, calling speak() immediately after cancel() can silently drop audio
      if (wasSpeakingSystem) {
        speechTimerRef.current = window.setTimeout(() => {
          speechTimerRef.current = null
          startUtterance()
        }, 60)
      } else {
        startUtterance()
      }
    },
    [
      engine,
      status,
      stopAudioPlayback,
      supportsSystemSpeech,
      systemVoiceUri,
      unlockAudio,
      voice,
    ],
  )

  return {
    engine,
    setEngine,
    kokoroDtype,
    supportsSystemSpeech,
    systemVoices,
    systemVoiceUri,
    setSystemVoiceUri,
    status,
    progress,
    progressText,
    error,
    isSpeaking,
    isSynthesizing,
    voice,
    autoSpeak,
    setVoice,
    setAutoSpeak,
    loadTTS,
    unloadTTS,
    speak,
    stopSpeaking,
    unlockAudio,
  }
}
