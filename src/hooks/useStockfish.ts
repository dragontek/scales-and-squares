import { useCallback, useEffect, useRef, useState } from 'react'

export interface EngineEvaluation {
  bestMove: string | null
  /** Centipawn score normalized to White's perspective (+ = White better) */
  evalCp: number | null
  /** Mate in N moves normalized to White's perspective (+ = White mates, - = Black mates) */
  mate: number | null
  /** Principal variation in UCI notation */
  pv: string[]
}

interface PendingSearch {
  resolve: (result: EngineEvaluation | null) => void
  sideToMove: 'w' | 'b'
  evalCp: number | null
  mate: number | null
  pv: string[]
}

function getSideToMoveFromFen(fen: string): 'w' | 'b' {
  const parts = fen.trim().split(/\s+/)
  return parts[1] === 'b' ? 'b' : 'w'
}

export function useStockfish() {
  const workerRef = useRef<Worker | null>(null)
  const pendingRef = useRef<PendingSearch | null>(null)
  const [isReady, setIsReady] = useState(false)
  const [isThinking, setIsThinking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const workerUrl = `${import.meta.env.BASE_URL}stockfish/stockfish-19-lite-single.js`
    const worker = new Worker(workerUrl)
    workerRef.current = worker

    worker.onmessage = (event: MessageEvent<string>) => {
      const line = typeof event.data === 'string' ? event.data.trim() : ''
      if (!line) return

      if (line === 'uciok') {
        worker.postMessage('isready')
        return
      }

      if (line === 'readyok') {
        setIsReady(true)
        return
      }

      if (line.startsWith('info') && pendingRef.current) {
        const pending = pendingRef.current
        const sign = pending.sideToMove === 'w' ? 1 : -1

        const cpMatch = line.match(/\bscore cp (-?\d+)/)
        if (cpMatch) {
          pending.evalCp = Number.parseInt(cpMatch[1], 10) * sign
          pending.mate = null
        } else {
          const mateMatch = line.match(/\bscore mate (-?\d+)/)
          if (mateMatch) {
            pending.mate = Number.parseInt(mateMatch[1], 10) * sign
            pending.evalCp = null
          }
        }

        const pvMatch = line.match(/\bpv\s+(.+)$/)
        if (pvMatch) {
          pending.pv = pvMatch[1].trim().split(/\s+/).slice(0, 6)
        }
        return
      }

      if (line.startsWith('bestmove')) {
        const parts = line.split(/\s+/)
        const bestMove = parts[1] && parts[1] !== '(none)' ? parts[1] : null
        setIsThinking(false)

        if (pendingRef.current) {
          const pending = pendingRef.current
          pendingRef.current = null
          pending.resolve({
            bestMove,
            evalCp: pending.evalCp,
            mate: pending.mate,
            pv: pending.pv,
          })
        }
      }
    }

    worker.onerror = (event: ErrorEvent) => {
      setError(event.message || 'Failed to initialize Stockfish engine.')
      setIsThinking(false)
      if (pendingRef.current) {
        const { resolve } = pendingRef.current
        pendingRef.current = null
        resolve(null)
      }
    }

    worker.postMessage('uci')

    return () => {
      if (pendingRef.current) {
        pendingRef.current.resolve(null)
        pendingRef.current = null
      }
      worker.terminate()
      workerRef.current = null
    }
  }, [])

  const stopThinking = useCallback(() => {
    if (pendingRef.current) {
      pendingRef.current.resolve(null)
      pendingRef.current = null
    }
    if (workerRef.current) {
      workerRef.current.postMessage('stop')
    }
    setIsThinking(false)
  }, [])

  const runSearch = useCallback(
    (
      fen: string,
      skillLevel: number,
      depth: number,
      markThinking: boolean,
    ): Promise<EngineEvaluation | null> => {
      const worker = workerRef.current
      if (!worker || !isReady) {
        return Promise.resolve(null)
      }

      if (pendingRef.current) {
        pendingRef.current.resolve(null)
        pendingRef.current = null
        worker.postMessage('stop')
      }

      if (markThinking) {
        setIsThinking(true)
      }

      const sideToMove = getSideToMoveFromFen(fen)

      return new Promise<EngineEvaluation | null>((resolve) => {
        pendingRef.current = {
          resolve,
          sideToMove,
          evalCp: null,
          mate: null,
          pv: [],
        }
        const clampedSkill = Math.max(0, Math.min(20, Math.round(skillLevel)))
        const clampedDepth = Math.max(1, Math.min(20, Math.round(depth)))
        worker.postMessage(`setoption name Skill Level value ${clampedSkill}`)
        worker.postMessage(`position fen ${fen}`)
        worker.postMessage(`go depth ${clampedDepth}`)
      })
    },
    [isReady],
  )

  const askForMove = useCallback(
    (
      fen: string,
      skillLevel: number,
      depth: number,
    ): Promise<EngineEvaluation | null> => {
      return runSearch(fen, skillLevel, depth, true)
    },
    [runSearch],
  )

  const evaluatePosition = useCallback(
    (fen: string, depth = 10): Promise<EngineEvaluation | null> => {
      return runSearch(fen, 20, depth, false)
    },
    [runSearch],
  )

  return {
    isReady,
    isThinking,
    error,
    askForMove,
    evaluatePosition,
    stopThinking,
  }
}
