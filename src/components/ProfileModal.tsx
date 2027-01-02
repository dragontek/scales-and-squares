import { useEffect, useId, useState } from 'react'
import { Link2, LogOut, Save, Unlink, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { TavernDialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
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
  return <Link2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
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

  useEffect(() => {
    if (open) {
      void onRefreshSocial()
    }
  }, [open, onRefreshSocial])

  const handleClose = () => {
    setNameDraft(null)
    setNameMessage(null)
    setSocialMessage(null)
    onClose()
  }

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
      setSocialMessage({ type: 'success', text: `${label} account linked.` })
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
      setSocialMessage({ type: 'success', text: `${label} account unlinked.` })
    } else {
      setSocialMessage({
        type: 'error',
        text: res.error || `Could not unlink ${label}.`,
      })
    }
  }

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
    <TavernDialog
      open={open}
      onClose={handleClose}
      ariaLabelledBy={titleId}
      className="w-[calc(100%-2rem)] max-w-[420px]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#e7c16c] to-[#c89b3c] font-serif text-lg font-bold text-[#19120d] shadow-sm"
            aria-hidden="true"
          >
            {initial}
          </div>
          <div className="min-w-0">
            <h1 id={titleId} className="font-serif text-lg font-semibold text-foreground leading-tight">
              Tavern Profile
            </h1>
            {userEmail && (
              <p className="truncate text-xs text-muted-foreground">
                {userEmail}
              </p>
            )}
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={handleClose}
          aria-label="Close profile"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Quick Online Record */}
      <div
        className="grid grid-cols-4 gap-1.5 rounded-xl border border-border/70 bg-[#140f0b]/80 px-2 py-2.5"
        aria-label="Online record"
      >
        {[
          { label: 'Rating', value: rating },
          { label: 'Wins', value: wins },
          { label: 'Losses', value: losses },
          { label: 'Draws', value: draws },
        ].map((stat) => (
          <div key={stat.label} className="flex flex-col items-center gap-0.5">
            <span className="text-base font-bold tabular-nums text-foreground">
              {stat.value}
            </span>
            <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              {stat.label}
            </span>
          </div>
        ))}
      </div>

      <Separator />

      {/* Display Name */}
      <section className="flex flex-col gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-primary">
          Display Name
        </h2>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => void handleSaveName(e)}
        >
          <Input
            type="text"
            value={currentNameValue}
            onChange={(e) => setNameDraft(e.target.value)}
            placeholder="Your tavern name"
            aria-label="Display name"
            maxLength={24}
            required
          />
          <Button
            type="submit"
            size="sm"
            disabled={isBusy || !currentNameValue.trim()}
          >
            <Save className="h-3.5 w-3.5" />
            {isBusy ? 'Saving...' : 'Save'}
          </Button>
        </form>
        {nameMessage && (
          <p
            className={
              nameMessage.type === 'error'
                ? 'text-xs text-red-300'
                : 'text-xs text-emerald-300'
            }
            role={nameMessage.type === 'error' ? 'alert' : 'status'}
          >
            {nameMessage.text}
          </p>
        )}
      </section>

      <Separator />

      {/* Connected Social Accounts */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-primary">
            Connected Accounts
          </h2>
          {isLoadingSocial && (
            <span className="text-xs text-muted-foreground">Syncing...</span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Link social providers to sign in faster across devices.
        </p>

        <div className="flex flex-col gap-2">
          {providerList.map((prov) => {
            const linked = linkedAccounts.find(
              (a) => a.provider.toLowerCase() === prov.name.toLowerCase(),
            )
            const label = formatProviderName(prov.name, prov.displayName)
            return (
              <div
                key={prov.name}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-[#140f0b]/60 px-3 py-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ProviderIcon provider={prov.name} />
                  <span className="text-sm font-medium text-foreground">
                    {label}
                  </span>
                  {linked && <Badge variant="success">Linked</Badge>}
                </div>
                {linked ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    disabled={isBusy}
                    onClick={() => void handleUnlink(linked, label)}
                  >
                    <Unlink className="h-3.5 w-3.5" />
                    Unlink
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    size="xs"
                    disabled={isBusy}
                    onClick={() => void handleLink(prov.name, label)}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Link
                  </Button>
                )}
              </div>
            )
          })}
        </div>

        {socialMessage && (
          <p
            className={
              socialMessage.type === 'error'
                ? 'text-xs text-red-300'
                : 'text-xs text-emerald-300'
            }
            role={socialMessage.type === 'error' ? 'alert' : 'status'}
          >
            {socialMessage.text}
          </p>
        )}
      </section>

      <Separator />

      <div className="flex justify-end">
        <Button
          variant="destructive"
          size="sm"
          disabled={isBusy}
          onClick={() => {
            handleClose()
            void onSignOut()
          }}
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </Button>
      </div>
    </TavernDialog>
  )
}
