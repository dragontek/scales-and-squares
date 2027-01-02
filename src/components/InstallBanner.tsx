import { Download, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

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
    <aside
      className="install-banner"
      aria-label="Install Scales and Squares PWA"
    >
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
          <Button size="sm" onClick={onInstall}>
            <Download className="h-3.5 w-3.5" />
            Install
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onDismiss}
          aria-label="Dismiss install prompt"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </aside>
  )
}
