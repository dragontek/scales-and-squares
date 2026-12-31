import { useCallback, useEffect, useRef, useState } from 'react'
import type { InitProgressReport, MLCEngineInterface } from '@mlc-ai/web-llm'

export const COACH_MODEL_ID = 'Llama-3.2-1B-Instruct-q4f16_1-MLC'

export type CoachStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface CoachComment {
  id: string
  moveSan: string
  actor: 'White' | 'Black'
  text: string
}

export function useLocalCoach() {
  const engineRef = useRef<MLCEngineInterface | null>(null)
  const workerRef = useRef<Worker | null>(null)
  const requestIdRef = useRef(0)

  const [status, setStatus] = useState<CoachStatus>('idle')
  const [progress, setProgress] = useState(0)
  const [progressText, setProgressText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isCommenting, setIsCommenting] = useState(false)
  const [comments, setComments] = useState<CoachComment[]>([])

  const supportsWebGPU = typeof navigator !== 'undefined' && 'gpu' in navigator

  const cleanup = useCallback(async () => {
    requestIdRef.current += 1
    if (engineRef.current) {
      try {
        await engineRef.current.unload()
      } catch {
        // Ignore cleanup errors if worker already closed
      }
      engineRef.current = null
    }
    if (workerRef.current) {
      workerRef.current.terminate()
      workerRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => {
      void cleanup()
    }
  }, [cleanup])

  const loadCoach = useCallback(async () => {
    if (status === 'loading' || status === 'ready') return

    if (!supportsWebGPU) {
      setStatus('error')
      setError(
        'WebGPU is not available in this browser. Try Chrome, Edge, or Safari with WebGPU enabled.',
      )
      return
    }

    setStatus('loading')
    setError(null)
    setProgress(0)
    setProgressText('Starting WebLLM worker...')

    try {
      const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm')

      const worker = new Worker(
        new URL('../workers/coach.worker.ts', import.meta.url),
        { type: 'module' },
      )
      workerRef.current = worker

      const engine = await CreateWebWorkerMLCEngine(worker, COACH_MODEL_ID, {
        initProgressCallback: (report: InitProgressReport) => {
          setProgress(report.progress)
          setProgressText(report.text)
        },
      })

      engineRef.current = engine
      setStatus('ready')
      setProgress(1)
      setProgressText('Local AI Coach ready (cached for offline use).')
    } catch (err) {
      await cleanup()
      setStatus('error')
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load local AI Coach model.',
      )
    }
  }, [cleanup, status, supportsWebGPU])

  const unloadCoach = useCallback(async () => {
    await cleanup()
    setStatus('idle')
    setProgress(0)
    setProgressText('')
    setError(null)
    setIsCommenting(false)
  }, [cleanup])

  const clearComments = useCallback(() => {
    requestIdRef.current += 1
    setIsCommenting(false)
    setComments([])
  }, [])

  const commentOnMove = useCallback(
    async (
      moveSan: string,
      fen: string,
      actor: 'White' | 'Black' = 'White',
    ): Promise<string | null> => {
      const engine = engineRef.current
      if (!engine || status !== 'ready') return null

      const currentRequestId = ++requestIdRef.current
      setIsCommenting(true)

      try {
        const reply = await engine.chat.completions.create({
          messages: [
            {
              role: 'system',
              content:
                'You are a concise, encouraging chess coach. Reply with exactly one short sentence (under 24 words) explaining the strategic or tactical idea behind the move. No markdown, no bullet points, no preamble.',
            },
            {
              role: 'user',
              content: `${actor} just played ${moveSan}. Resulting FEN: ${fen}. Give a 1-sentence coaching comment.`,
            },
          ],
          temperature: 0.4,
          max_tokens: 64,
        })

        if (currentRequestId !== requestIdRef.current) {
          return null
        }

        const text = reply.choices[0]?.message?.content?.trim() ?? ''
        if (text) {
          setComments((prev) => [
            {
              id: `${Date.now()}-${currentRequestId}`,
              moveSan,
              actor,
              text,
            },
            ...prev.slice(0, 19),
          ])
        }
        return text || null
      } catch (err) {
        if (currentRequestId === requestIdRef.current) {
          setError(
            err instanceof Error ? err.message : 'Coach failed to comment.',
          )
        }
        return null
      } finally {
        if (currentRequestId === requestIdRef.current) {
          setIsCommenting(false)
        }
      }
    },
    [status],
  )

  return {
    status,
    progress,
    progressText,
    error,
    isCommenting,
    comments,
    supportsWebGPU,
    loadCoach,
    unloadCoach,
    commentOnMove,
    clearComments,
  }
}
