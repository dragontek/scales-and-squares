interface InstallBannerProps {
  canPromptInstall: boolean
  showIosHint: boolean
  dismissed: boolean
  onInstall: () => void
  onDismiss: () => void
}

export function InstallBanner({
  canPromptInstall,
  showIosHint,
  dismissed,
  onInstall,
  onDismiss,
}: InstallBannerProps) {
  if (dismissed || (!canPromptInstall && !showIosHint)) {
    return null
  }

  return (
    <aside className="install-banner" aria-label="Install Chess PWA">
      <img
        src={`${import.meta.env.BASE_URL}pwa-192x192.png`}
        alt=""
        width={40}
        height={40}
        className="install-icon"
      />
      <div className="install-copy">
        <strong>Install Scales &amp; Squares</strong>
        {canPromptInstall ? (
          <span>Add to your home screen for full-screen offline play.</span>
        ) : (
          <span>
            Tap <strong>Share</strong> then <strong>Add to Home Screen</strong>{' '}
            for full-screen offline play.
          </span>
        )}
      </div>

      <div className="install-actions">
        {canPromptInstall && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onInstall}
          >
            Install
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onDismiss}
          aria-label="Dismiss install prompt"
        >
          ✕
        </button>
      </div>
    </aside>
  )
}
