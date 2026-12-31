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

export function useKokoroTTS() {
  const workerRef = useRef<Worker | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioUrlRef = useRef<string | null>(null)
  const requestIdRef = useRef(0)

  const [status, setStatus] = useState<TTSStatus>('idle')
  const [progress, setProgress] = useState(0)
  const [progressText, setProgressText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [voice, setVoice] = useState<KokoroVoiceId>('bm_george')
  const [autoSpeak, setAutoSpeak] = useState(true)

  const stopAudioPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
      audioRef.current = null
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
    setIsSpeaking(false)
  }, [])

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
    }
  }, [cleanup])

  const loadTTS = useCallback(() => {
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
        if (msg.id !== requestIdRef.current) return

        stopAudioPlayback()
        const url = URL.createObjectURL(msg.blob)
        audioUrlRef.current = url
        const audio = new Audio(url)
        audioRef.current = audio

        audio.onended = () => {
          stopAudioPlayback()
        }
        audio.onerror = () => {
          stopAudioPlayback()
          setError('Audio playback failed in this browser.')
        }

        void audio.play().catch(() => {
          stopAudioPlayback()
          setError(
            'Browser blocked autoplay. Tap the speaker icon on a comment to play.',
          )
        })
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
  }, [cleanup, status, stopAudioPlayback])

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
    [status, stopAudioPlayback, voice],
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
  }
}
