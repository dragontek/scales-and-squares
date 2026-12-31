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
      aria-label="Loading Scales & Squares"
    >
      <div className="splash-card">
        <img
          src={`${import.meta.env.BASE_URL}favicon.svg`}
          alt=""
          width={88}
          height={88}
          className="splash-logo"
        />
        <h1 className="splash-title">Scales &amp; Squares</h1>
        <p className="splash-byline">by Dragontek Software</p>
        <p className="splash-subtitle">
          Old English Pub Tabletop · Chess · Reversi · Connect Four · Checkers
        </p>

        <div className="splash-loader" aria-hidden="true">
          <div className="splash-loader-bar" />
        </div>

        <span className="splash-status">
          {isEngineReady ? 'Boards Ready' : 'Setting the tabletop...'}
        </span>
      </div>
    </div>
  )
}
