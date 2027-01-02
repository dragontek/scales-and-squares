import { useCallback, useEffect, useRef, useState } from 'react'
import type { InitProgressReport, MLCEngineInterface } from '@mlc-ai/web-llm'
import type { MoveAnalysis, MoveQuality } from '../games/chess/analysis'
import { callGameApi, isBackendConfigured } from '../lib/pocketbase'

export interface CoachModelOption {
  id: string
  label: string
}

export type CoachEngineMode = 'local' | 'online'

export const COACH_MODELS: CoachModelOption[] = [
  {
    id: 'SmolLM2-360M-Instruct-q4f16_1-MLC',
    label: 'SmolLM2 360M (~250 MB, iPad / Mobile)',
  },
  {
    id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC',
    label: 'Qwen 2.5 0.5B (~400 MB, Compact)',
  },
  {
    id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC',
    label: 'Llama 3.2 1B (~0.9 GB, Balanced)',
  },
  {
    id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC',
    label: 'Llama 3.2 3B (~2.0 GB, Smarter)',
  },
  {
    id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC',
    label: 'Qwen 2.5 3B (~1.9 GB, Analytical)',
  },
]

function isMobileOrIPad(): boolean {
  if (typeof navigator === 'undefined') return false
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return true
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
}

function defaultCoachModelId(): string {
  // iPads & phones have stricter Safari WebGPU tab memory limits (~1.5 GB)
  return isMobileOrIPad()
    ? 'SmolLM2-360M-Instruct-q4f16_1-MLC'
    : 'Llama-3.2-1B-Instruct-q4f16_1-MLC'
}

interface WebGPUAdapterLike {
  features?: { has(name: string): boolean }
}

interface WebGPUNavigatorLike {
  gpu?: {
    requestAdapter: () => Promise<WebGPUAdapterLike | null>
  }
}

export type CoachStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface CoachComment {
  id: string
  moveSan: string
  moveLabel: string
  quality: MoveQuality
  evalLabel: string
  bestMoveSan: string | null
  bestMoveLabel: string | null
  text: string
  source: 'llm' | 'online' | 'stockfish'
}

function buildGroundedPrompt(
  analysis: MoveAnalysis,
  recentComments: string[],
): string {
  const lines = [
    `Move played by White: ${analysis.movePlain}`,
    `Facts: ${analysis.moveFacts.join('; ')}`,
    `Game phase: ${analysis.phase} | ${analysis.materialSummary}`,
    `Stockfish verdict: ${analysis.quality.toUpperCase()}${
      analysis.deltaPawns !== null
        ? ` (change ${analysis.deltaPawns >= 0 ? '+' : ''}${analysis.deltaPawns.toFixed(1)} pawns)`
        : ''
    }`,
  ]

  if (analysis.bestMovePlain) {
    lines.push(`Stronger alternative: ${analysis.bestMovePlain}`)
  }
  if (
    analysis.refutationPlain &&
    (analysis.quality === 'inaccuracy' ||
      analysis.quality === 'mistake' ||
      analysis.quality === 'blunder')
  ) {
    lines.push(`Black's strongest reply to watch for: ${analysis.refutationPlain}`)
  }
  if (recentComments.length > 0) {
    lines.push(
      `Do NOT repeat sentence starters or phrasing from your recent comments: ${recentComments.map((c) => `"${c}"`).join(' | ')}`,
    )
  }

  lines.push(
    'Give 1 natural, beginner-friendly coaching sentence (under 24 words) in plain English. NEVER use algebraic notation like Bxh3, Nxe5, or O-O; always refer to pieces by full name (bishop, knight, pawn, queen, rook, king).',
  )
  return lines.join('\n')
}

export function useLocalCoach() {
  const engineRef = useRef<MLCEngineInterface | null>(null)
  const workerRef = useRef<Worker | null>(null)
  const requestIdRef = useRef(0)
  const recentTextsRef = useRef<string[]>([])

  const [engineMode, setEngineMode] = useState<CoachEngineMode>('local')
  const [modelId, setModelId] = useState<string>(() => defaultCoachModelId())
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

  const loadCoach = useCallback(
    async (targetModelId?: string) => {
      if (status === 'loading') return

      let modelToLoad = targetModelId ?? modelId

      if (!supportsWebGPU) {
        setStatus('error')
        setError(
          'WebGPU is not enabled in this browser. On iPad/Safari, enable WebGPU in Settings → Apps → Safari → Advanced → Feature Flags, or use built-in Stockfish / Online Coach.',
        )
        return
      }

      if (engineRef.current) {
        await cleanup()
      }

      setStatus('loading')
      setError(null)
      setProgress(0)
      setProgressText('Checking WebGPU support...')

      try {
        // Preflight WebGPU adapter & shader-f16 capability (crucial on iPadOS Safari)
        const gpu = (navigator as unknown as WebGPUNavigatorLike).gpu
        const adapter = gpu ? await gpu.requestAdapter() : null
        if (!adapter) {
          setStatus('error')
          setError(
            'Could not acquire a WebGPU adapter on this device. Built-in Stockfish coaching still works automatically.',
          )
          return
        }

        const hasF16 = Boolean(adapter.features?.has('shader-f16'))
        if (!hasF16 && modelToLoad.includes('-q4f16_1-MLC')) {
          modelToLoad = modelToLoad.replace('-q4f16_1-MLC', '-q4f32_1-MLC')
        }

        setProgressText('Starting WebLLM engine...')
        const { CreateMLCEngine, CreateWebWorkerMLCEngine } = await import(
          '@mlc-ai/web-llm'
        )

        const initProgressCallback = (report: InitProgressReport) => {
          setProgress(report.progress)
          setProgressText(report.text)
        }

        let engine: MLCEngineInterface
        try {
          const worker = new Worker(
            new URL('../workers/coach.worker.ts', import.meta.url),
            { type: 'module' },
          )
          workerRef.current = worker

          // Guard against silent worker crashes (common on iPadOS Safari WebGPU workers)
          const workerFailure = new Promise<never>((_, reject) => {
            worker.onerror = (ev) => {
              reject(
                new Error(
                  ev.message || 'WebLLM worker failed to initialize.',
                ),
              )
            }
            worker.onmessageerror = () => {
              reject(new Error('WebLLM worker message serialization error.'))
            }
          })

          engine = await Promise.race([
            CreateWebWorkerMLCEngine(worker, modelToLoad, {
              initProgressCallback,
            }),
            workerFailure,
          ])
        } catch (workerErr) {
          // Terminate failed worker and retry on the main thread (Safari/iPadOS fallback)
          if (workerRef.current) {
            workerRef.current.terminate()
            workerRef.current = null
          }
          setProgress(0)
          setProgressText(
            'Worker WebGPU unavailable; retrying on main thread...',
          )
          try {
            engine = await CreateMLCEngine(modelToLoad, {
              initProgressCallback,
            })
          } catch (mainErr) {
            throw mainErr instanceof Error ? mainErr : workerErr
          }
        }

        engineRef.current = engine
        setStatus('ready')
        setProgress(1)
        setProgressText('Local AI Coach ready (cached for offline use).')
      } catch (err) {
        await cleanup()
        setStatus('error')
        const rawMsg =
          err instanceof Error
            ? err.message
            : 'Failed to load local AI Coach model.'
        const isMemoryHint = /memory|oom|alloc|buffer|quota/i.test(rawMsg)
        setError(
          isMemoryHint
            ? `${rawMsg} Try the smaller SmolLM2 360M model for iPad/mobile.`
            : rawMsg,
        )
      }
    },
    [cleanup, modelId, status, supportsWebGPU],
  )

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
    recentTextsRef.current = []
    setIsCommenting(false)
    setComments([])
  }, [])

  const commentOnMove = useCallback(
    async (
      analysis: MoveAnalysis,
      options?: { onlineAllowed?: boolean },
    ): Promise<string | null> => {
      const currentRequestId = ++requestIdRef.current
      const entryId = `${Date.now()}-${currentRequestId}`
      const userPrompt = buildGroundedPrompt(
        analysis,
        recentTextsRef.current.slice(0, 3),
      )

      // Online AI Coach mode (uses PocketBase Go endpoint when Online Mode is active)
      if (
        engineMode === 'online' &&
        options?.onlineAllowed &&
        isBackendConfigured
      ) {
        setIsCommenting(true)
        setError(null)
        try {
          const { comment } = await callGameApi<{ comment?: string }>(
            'online-coach',
            {
              prompt: userPrompt,
            },
          )
          if (currentRequestId !== requestIdRef.current) return null
          const text = comment?.trim() || analysis.fallbackSummary
          recentTextsRef.current = [text, ...recentTextsRef.current.slice(0, 4)]
          setComments((prev) => [
            {
              id: entryId,
              moveSan: analysis.moveSan,
              moveLabel: analysis.moveLabel,
              quality: analysis.quality,
              evalLabel: analysis.evalLabel,
              bestMoveSan: analysis.bestMoveSan,
              bestMoveLabel: analysis.bestMoveLabel,
              text,
              source: comment?.trim() ? 'online' : 'stockfish',
            },
            ...prev.slice(0, 19),
          ])
          return text
        } catch (err) {
          if (currentRequestId === requestIdRef.current) {
            setError(
              err instanceof Error
                ? err.message
                : 'Online AI Coach unavailable; using Stockfish analysis.',
            )
            setComments((prev) => [
              {
                id: entryId,
                moveSan: analysis.moveSan,
                moveLabel: analysis.moveLabel,
                quality: analysis.quality,
                evalLabel: analysis.evalLabel,
                bestMoveSan: analysis.bestMoveSan,
                bestMoveLabel: analysis.bestMoveLabel,
                text: analysis.fallbackSummary,
                source: 'stockfish',
              },
              ...prev.slice(0, 19),
            ])
          }
          return analysis.fallbackSummary
        } finally {
          if (currentRequestId === requestIdRef.current) {
            setIsCommenting(false)
          }
        }
      }

      const engine = engineRef.current

      // Always record Stockfish's grounded verdict right away if local LLM isn't loaded
      if (!engine || status !== 'ready') {
        setComments((prev) => [
          {
            id: entryId,
            moveSan: analysis.moveSan,
            moveLabel: analysis.moveLabel,
            quality: analysis.quality,
            evalLabel: analysis.evalLabel,
            bestMoveSan: analysis.bestMoveSan,
            bestMoveLabel: analysis.bestMoveLabel,
            text: analysis.fallbackSummary,
            source: 'stockfish',
          },
          ...prev.slice(0, 19),
        ])
        return analysis.fallbackSummary
      }

      setIsCommenting(true)

      try {
        const reply = await engine.chat.completions.create({
          messages: [
            {
              role: 'system',
              content:
                'You are a warm, beginner-friendly British chess coach at an old English pub. Use ONLY the facts given—never invent captures, checks, or squares. Speak in plain everyday English: NEVER use chess notation like Bxh3, Nxe5, or O-O; always name the piece and square (e.g. "your bishop to h3", "castling kingside"). Vary your phrasing every move. Reply with 1 concise plain-text sentence (no quotes, no markdown, no preamble).',
            },
            {
              role: 'user',
              content: userPrompt,
            },
          ],
          temperature: 0.65,
          presence_penalty: 0.65,
          frequency_penalty: 0.4,
          max_tokens: 72,
        })

        if (currentRequestId !== requestIdRef.current) {
          return null
        }

        const raw = reply.choices[0]?.message?.content?.trim() ?? ''
        const text =
          raw.replace(/^["']|["']$/g, '').trim() || analysis.fallbackSummary

        recentTextsRef.current = [text, ...recentTextsRef.current.slice(0, 4)]

        setComments((prev) => [
          {
            id: entryId,
            moveSan: analysis.moveSan,
            moveLabel: analysis.moveLabel,
            quality: analysis.quality,
            evalLabel: analysis.evalLabel,
            bestMoveSan: analysis.bestMoveSan,
            bestMoveLabel: analysis.bestMoveLabel,
            text,
            source: raw ? 'llm' : 'stockfish',
          },
          ...prev.slice(0, 19),
        ])
        return text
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
    [engineMode, status],
  )

  return {
    engineMode,
    setEngineMode,
    modelId,
    setModelId,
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
