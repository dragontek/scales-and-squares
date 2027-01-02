import { useEffect, useId, useRef, useState } from 'react'
import type {
  ExternalAuthEntry,
  OAuthProviderOption,
} from '../hooks/useAuth'
import type { UserProfileRecord } from '../lib/pocketbase'

interface ProfileModalProps {
  open: boolean
  onClose: () => void
  displayName: string
  userEmail: string | null
  profile: UserProfileRecord | null
  isBusy: boolean
  isLoadingSocial: boolean
  linkedAccounts: ExternalAuthEntry[]
  availableProviders: OAuthProviderOption[]
  onRefreshSocial: () => Promise<void>
  onUpdateDisplayName: (name: string) => Promise<{ ok: boolean; error?: string }>
  onLinkProvider: (provider: string) => Promise<{ ok: boolean; error?: string }>
  onUnlinkProvider: (
    externalAuthId: string,
  ) => Promise<{ ok: boolean; error?: string }>
  onSignOut: () => Promise<void>
}

function ProviderIcon({ provider }: { provider: string }) {
  const key = provider.toLowerCase()
  if (key === 'google') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#EA4335"
          d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12S6.8 21.5 12 21.5c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12z"
        />
        <path
          fill="#34A853"
          d="M3.6 7.5l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 8.2 2.5 5 4.7 3.6 7.5z"
        />
        <path
          fill="#FBBC05"
          d="M12 21.5c2.6 0 4.8-.9 6.4-2.4l-3-2.5c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.5 3.2 4.8 5.5 8.8 5.5z"
        />
        <path
          fill="#4285F4"
          d="M21.1 14.2c.1-.4.1-.8.1-1.3 0-.5-.1-.9-.1-1.3H12v3.9h5.4c-.3 1.2-1 2.1-2 2.8l3 2.5c1.7-1.6 2.7-3.9 2.7-6.6z"
        />
      </svg>
    )
  }
  if (key === 'apple') {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
      </svg>
    )
  }
  return <span aria-hidden="true">🔗</span>
}

function formatProviderName(name: string, displayName?: string): string {
  if (displayName && displayName.toLowerCase() !== name.toLowerCase()) {
    return displayName
  }
  if (!name) return 'Account'
  return name.charAt(0).toUpperCase() + name.slice(1)
}

export function ProfileModal({
  open,
  onClose,
  displayName,
  userEmail,
  profile,
  isBusy,
  isLoadingSocial,
  linkedAccounts,
  availableProviders,
  onRefreshSocial,
  onUpdateDisplayName,
  onLinkProvider,
  onUnlinkProvider,
  onSignOut,
}: ProfileModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [nameDraft, setNameDraft] = useState<string | null>(null)
  const [nameMessage, setNameMessage] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)
  const [socialMessage, setSocialMessage] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)

  const currentNameValue = nameDraft ?? displayName

  // Sync open prop with native <dialog>.showModal() / close()
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open) {
      if (!dialog.open) {
        dialog.showModal()
      }
      void onRefreshSocial()
    } else if (dialog.open) {
      dialog.close()
    }
  }, [open, onRefreshSocial])

  // Sync native Esc / closedby="any" dismissal back to React state + Safari fallback
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const handleClose = () => {
      dialog.returnValue = ''
      setNameDraft(null)
      setNameMessage(null)
      setSocialMessage(null)
      onClose()
    }
    dialog.addEventListener('close', handleClose)

    // Light-dismiss fallback for browsers without native closedby support (Safari)
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (e: PointerEvent) => {
        const rect = dialog.getBoundingClientRect()
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        )
      }
      let pressedOutside = false
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e)
      }
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e) && dialog.open) {
          dialog.close()
        }
        pressedOutside = false
      }
      dialog.addEventListener('pointerdown', onPointerDown)
      dialog.addEventListener('pointerup', onPointerUp)
      return () => {
        dialog.removeEventListener('close', handleClose)
        dialog.removeEventListener('pointerdown', onPointerDown)
        dialog.removeEventListener('pointerup', onPointerUp)
      }
    }

    return () => {
      dialog.removeEventListener('close', handleClose)
    }
  }, [onClose])

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault()
    setNameMessage(null)
    const trimmed = currentNameValue.trim()
    if (!trimmed) {
      setNameMessage({ type: 'error', text: 'Display name cannot be empty.' })
      return
    }
    if (trimmed === displayName) {
      setNameMessage({ type: 'success', text: 'Display name is up to date.' })
      return
    }
    const res = await onUpdateDisplayName(trimmed)
    if (res.ok) {
      setNameDraft(null)
      setNameMessage({ type: 'success', text: 'Display name saved.' })
    } else {
      setNameMessage({
        type: 'error',
        text: res.error || 'Could not update display name.',
      })
    }
  }

  const handleLink = async (providerName: string, label: string) => {
    setSocialMessage(null)
    const res = await onLinkProvider(providerName)
    if (res.ok) {
      setSocialMessage({
        type: 'success',
        text: `${label} account linked.`,
      })
    } else {
      setSocialMessage({
        type: 'error',
        text: res.error || `Could not link ${label}.`,
      })
    }
  }

  const handleUnlink = async (entry: ExternalAuthEntry, label: string) => {
    setSocialMessage(null)
    const res = await onUnlinkProvider(entry.id)
    if (res.ok) {
      setSocialMessage({
        type: 'success',
        text: `${label} account unlinked.`,
      })
    } else {
      setSocialMessage({
        type: 'error',
        text: res.error || `Could not unlink ${label}.`,
      })
    }
  }

  const handleSignOutClick = async () => {
    dialogRef.current?.close()
    await onSignOut()
  }

  // Merge server-advertised providers with any already-linked providers
  const providerList: OAuthProviderOption[] = [...availableProviders]
  for (const linked of linkedAccounts) {
    if (
      linked.provider &&
      !providerList.some(
        (p) => p.name.toLowerCase() === linked.provider.toLowerCase(),
      )
    ) {
      providerList.push({
        name: linked.provider,
        displayName: formatProviderName(linked.provider),
      })
    }
  }

  const initial = (displayName || userEmail || 'P').trim().charAt(0).toUpperCase()
  const rating = profile?.rating ?? 1200
  const wins = profile?.wins ?? 0
  const losses = profile?.losses ?? 0
  const draws = profile?.draws ?? 0

  return (
    <dialog
      ref={dialogRef}
      className="tavern-dialog profile-modal-card"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="modal-header">
        <div className="profile-header-identity">
          <div className="profile-avatar" aria-hidden="true">
            {initial}
          </div>
          <div>
            <h1 id={titleId} className="dialog-title">
              Tavern Profile
            </h1>
            {userEmail && <p className="panel-meta">{userEmail}</p>}
          </div>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close profile"
        >
          ✕
        </button>
      </div>

      {/* Quick Online Record */}
      <div className="profile-stats-strip" aria-label="Online record">
        <div className="profile-stat">
          <span className="profile-stat-value">{rating}</span>
          <span className="profile-stat-label">Rating</span>
        </div>
        <div className="profile-stat">
          <span className="profile-stat-value">{wins}</span>
          <span className="profile-stat-label">Wins</span>
        </div>
        <div className="profile-stat">
          <span className="profile-stat-value">{losses}</span>
          <span className="profile-stat-label">Losses</span>
        </div>
        <div className="profile-stat">
          <span className="profile-stat-value">{draws}</span>
          <span className="profile-stat-label">Draws</span>
        </div>
      </div>

      {/* Display Name Section */}
      <section className="profile-section">
        <h2 className="profile-section-title">Display Name</h2>
        <form
          className="profile-name-form"
          onSubmit={(e) => void handleSaveName(e)}
        >
          <input
            type="text"
            className="room-code-input"
            value={currentNameValue}
            onChange={(e) => setNameDraft(e.target.value)}
            placeholder="Your tavern name"
            aria-label="Display name"
            maxLength={24}
            required
          />
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={isBusy || !currentNameValue.trim()}
          >
            {isBusy ? 'Saving...' : 'Save'}
          </button>
        </form>
        {nameMessage && (
          <p
            className={
              nameMessage.type === 'error'
                ? 'alert-error profile-feedback'
                : 'profile-feedback-success'
            }
            role={nameMessage.type === 'error' ? 'alert' : 'status'}
          >
            {nameMessage.text}
          </p>
        )}
      </section>

      {/* Connected Social Accounts Section */}
      <section className="profile-section">
        <div className="profile-section-head">
          <h2 className="profile-section-title">Connected Accounts</h2>
          {isLoadingSocial && <span className="panel-meta">Syncing...</span>}
        </div>
        <p className="panel-meta">
          Link social providers to sign in faster across devices.
        </p>

        <div className="profile-provider-list">
          {providerList.map((prov) => {
            const linked = linkedAccounts.find(
              (a) => a.provider.toLowerCase() === prov.name.toLowerCase(),
            )
            const label = formatProviderName(prov.name, prov.displayName)
            return (
              <div key={prov.name} className="profile-provider-row">
                <div className="profile-provider-info">
                  <ProviderIcon provider={prov.name} />
                  <span className="profile-provider-name">{label}</span>
                  {linked && (
                    <span className="pill pill-ok profile-linked-pill">
                      Linked
                    </span>
                  )}
                </div>
                {linked ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    disabled={isBusy}
                    onClick={() => void handleUnlink(linked, label)}
                  >
                    Unlink
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    disabled={isBusy}
                    onClick={() => void handleLink(prov.name, label)}
                  >
                    Link
                  </button>
                )}
              </div>
            )
          })}
        </div>

        {socialMessage && (
          <p
            className={
              socialMessage.type === 'error'
                ? 'alert-error profile-feedback'
                : 'profile-feedback-success'
            }
            role={socialMessage.type === 'error' ? 'alert' : 'status'}
          >
            {socialMessage.text}
          </p>
        )}
      </section>

      <div className="profile-footer">
        <button
          type="button"
          className="btn btn-ghost btn-sm profile-signout-btn"
          disabled={isBusy}
          onClick={() => void handleSignOutClick()}
        >
          Sign Out
        </button>
      </div>
    </dialog>
  )
}
