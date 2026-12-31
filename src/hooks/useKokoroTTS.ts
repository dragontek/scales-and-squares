import { useCallback, useEffect, useRef, useState } from 'react'

export type TTSStatus = 'idle' | 'loading' | 'ready' | 'error'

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

export function useKokoroTTS() {
  const workerRef = useRef<Worker | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null)
  const fallbackAudioRef = useRef<HTMLAudioElement | null>(null)
  const fallbackUrlRef = useRef<string | null>(null)
  const requestIdRef = useRef(0)

  const [status, setStatus] = useState<TTSStatus>('idle')
  const [progress, setProgress] = useState(0)
  const [progressText, setProgressText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [voice, setVoice] = useState<KokoroVoiceId>('bm_george')
  const [autoSpeak, setAutoSpeak] = useState(true)

  // Must be called synchronously inside a user tap/click so iOS Safari & Android PWAs
  // unlock audio playback for subsequent async Kokoro synthesis.
  const unlockAudio = useCallback(() => {
    try {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = createAudioContext()
      }
      const ctx = audioCtxRef.current
      if (!ctx) return

      if (ctx.state === 'suspended') {
        void ctx.resume()
      }

      const silentBuffer = ctx.createBuffer(1, 1, 22050)
      const src = ctx.createBufferSource()
      src.buffer = silentBuffer
      src.connect(ctx.destination)
      src.start(0)
    } catch {
      // Ignore unlock errors; HTMLAudio fallback will still be attempted
    }
  }, [])

  const stopAudioPlayback = useCallback(() => {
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
    setIsSpeaking(false)
  }, [])

  const playBlob = useCallback(
    async (blob: Blob, id: number) => {
      if (id !== requestIdRef.current) return
      stopAudioPlayback()
      setIsSpeaking(true)

      // Prefer unlocked Web Audio API (works reliably after async synthesis on iOS/Android PWAs)
      const ctx = audioCtxRef.current
      if (ctx && ctx.state !== 'closed') {
        try {
          if (ctx.state === 'suspended') {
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

    setStatus('loading')
    setError(null)
    setProgress(0)
    setProgressText('Starting Kokoro TTS worker...')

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
        setProgress(1)
        setProgressText('Kokoro TTS ready (cached for offline use).')
        return
      }

      if (msg.type === 'audio') {
        void playBlob(msg.blob, msg.id)
        return
      }

      if (msg.type === 'error') {
        if (msg.id === undefined) {
          cleanup()
          setStatus('error')
          setError(msg.message)
        } else if (msg.id === requestIdRef.current) {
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

    worker.postMessage({ type: 'load' })
  }, [cleanup, playBlob, status, unlockAudio])

  const unloadTTS = useCallback(() => {
    cleanup()
    setStatus('idle')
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
      if (!trimmed || !workerRef.current || status !== 'ready') return

      stopAudioPlayback()
      setError(null)
      const id = ++requestIdRef.current
      setIsSpeaking(true)
      workerRef.current.postMessage({
        type: 'speak',
        id,
        text: trimmed,
        voice,
      })
    },
    [status, stopAudioPlayback, unlockAudio, voice],
  )

  return {
    status,
    progress,
    progressText,
    error,
    isSpeaking,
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
