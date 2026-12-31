import { useEffect, useState } from 'react'

interface SplashScreenProps {
  isEngineReady: boolean
  onFinish: () => void
}

export function SplashScreen({ isEngineReady, onFinish }: SplashScreenProps) {
  const [exiting, setExiting] = useState(false)

  useEffect(() => {
    const minDisplayMs = isEngineReady ? 950 : 1600
    const exitTimer = window.setTimeout(() => {
      setExiting(true)
    }, minDisplayMs)

    const doneTimer = window.setTimeout(() => {
      onFinish()
    }, minDisplayMs + 320)

    return () => {
      window.clearTimeout(exitTimer)
      window.clearTimeout(doneTimer)
    }
  }, [isEngineReady, onFinish])

  const handleSkip = () => {
    if (exiting) return
    setExiting(true)
    window.setTimeout(onFinish, 220)
  }

  return (
    <div
      className={`splash-screen ${exiting ? 'splash-exiting' : ''}`}
      onClick={handleSkip}
      role="status"
      aria-label="Loading Chess PWA"
    >
      <div className="splash-card">
        <img
          src={`${import.meta.env.BASE_URL}favicon.svg`}
          alt=""
          width={80}
          height={80}
          className="splash-logo"
        />
        <h1 className="splash-title">Chess PWA</h1>
        <p className="splash-subtitle">
          Offline Stockfish · Local AI Coach · Kokoro Voice
        </p>

        <div className="splash-loader" aria-hidden="true">
          <div className="splash-loader-bar" />
        </div>

        <span className="splash-status">
          {isEngineReady ? 'Stockfish Ready' : 'Warming up Stockfish WASM...'}
        </span>
      </div>
    </div>
  )
}
