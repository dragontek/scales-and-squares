import { useCallback, useEffect, useRef, useState } from 'react'

interface PendingSearch {
  resolve: (move: string | null) => void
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

      if (line.startsWith('bestmove')) {
        const parts = line.split(/\s+/)
        const bestMove = parts[1] && parts[1] !== '(none)' ? parts[1] : null
        setIsThinking(false)

        if (pendingRef.current) {
          const { resolve } = pendingRef.current
          pendingRef.current = null
          resolve(bestMove)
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

  const askForMove = useCallback(
    (fen: string, skillLevel: number, depth: number): Promise<string | null> => {
      const worker = workerRef.current
      if (!worker || !isReady) {
        return Promise.resolve(null)
      }

      // Cancel any in-flight search so stale replies are ignored
      if (pendingRef.current) {
        pendingRef.current.resolve(null)
        pendingRef.current = null
        worker.postMessage('stop')
      }

      setIsThinking(true)

      return new Promise<string | null>((resolve) => {
        pendingRef.current = { resolve }
        const clampedSkill = Math.max(0, Math.min(20, Math.round(skillLevel)))
        const clampedDepth = Math.max(1, Math.min(20, Math.round(depth)))
        worker.postMessage(`setoption name Skill Level value ${clampedSkill}`)
        worker.postMessage(`position fen ${fen}`)
        worker.postMessage(`go depth ${clampedDepth}`)
      })
    },
    [isReady],
  )

  return {
    isReady,
    isThinking,
    error,
    askForMove,
    stopThinking,
  }
}
