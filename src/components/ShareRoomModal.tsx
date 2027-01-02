import { useEffect, useId, useState } from 'react'
import { Check, Copy, QrCode, Share2, X } from 'lucide-react'
import QRCode from 'qrcode'
import { Button } from '@/components/ui/button'
import { TavernDialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

interface ShareRoomModalProps {
  open: boolean
  roomCode: string | null
  onClose: () => void
}

export function ShareRoomModal({
  open,
  roomCode,
  onClose,
}: ShareRoomModalProps) {
  const titleId = useId()
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [copiedState, setCopiedState] = useState<'none' | 'link' | 'code'>(
    'none',
  )

  const inviteUrl = roomCode
    ? `${window.location.origin}${window.location.pathname}?room=${roomCode}`
    : ''

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  useEffect(() => {
    if (!open || !inviteUrl) return
    let cancelled = false

    void QRCode.toDataURL(inviteUrl, {
      width: 220,
      margin: 2,
      color: {
        dark: '#1c1b19',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url)
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null)
      })

    return () => {
      cancelled = true
    }
  }, [inviteUrl, open])

  const copyText = async (value: string, kind: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedState(kind)
      window.setTimeout(() => setCopiedState('none'), 2000)
    } catch {
      // Ignore clipboard permission errors
    }
  }

  const handleNativeShare = async () => {
    if (!roomCode || !inviteUrl || !canNativeShare) return
    try {
      await navigator.share({
        title: `Scales & Squares — Room ${roomCode}`,
        text: `Join my room (${roomCode}) to play or spectate!`,
        url: inviteUrl,
      })
    } catch {
      // User dismissed share sheet
    }
  }

  return (
    <TavernDialog
      open={Boolean(open && roomCode)}
      onClose={onClose}
      ariaLabelledBy={titleId}
      className="w-[calc(100%-2rem)] max-w-[400px]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <QrCode className="h-4 w-4 text-primary" aria-hidden="true" />
          <h1
            id={titleId}
            className="font-serif text-lg font-semibold text-foreground"
          >
            Share Room
          </h1>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          aria-label="Close share dialog"
          autoFocus
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        Scan the QR code or share the link so friends can join to play or
        spectate and challenge the winner.
      </p>

      {qrDataUrl && (
        <div className="mx-auto rounded-xl bg-white p-3 shadow-md">
          <img
            src={qrDataUrl}
            alt={`QR code for room ${roomCode ?? ''}`}
            width={196}
            height={196}
          />
        </div>
      )}

      <div className="flex flex-col items-center gap-0.5 rounded-xl border border-border/70 bg-[#140f0b]/70 py-2.5">
        <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
          Room Code
        </span>
        <strong className="room-code-display">{roomCode}</strong>
      </div>

      <Input
        type="text"
        value={inviteUrl}
        readOnly
        aria-label="Invite URL"
        onFocus={(e) => e.currentTarget.select()}
      />

      <div className="flex flex-wrap gap-2">
        {canNativeShare && (
          <Button
            className="flex-1"
            onClick={() => void handleNativeShare()}
          >
            <Share2 className="h-4 w-4" />
            Share
          </Button>
        )}
        <Button
          variant={canNativeShare ? 'secondary' : 'default'}
          className="flex-1"
          onClick={() => void copyText(inviteUrl, 'link')}
        >
          {copiedState === 'link' ? (
            <>
              <Check className="h-4 w-4 text-emerald-300" />
              Copied Link
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" />
              Copy Link
            </>
          )}
        </Button>
        {roomCode && (
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => void copyText(roomCode, 'code')}
          >
            {copiedState === 'code' ? (
              <>
                <Check className="h-4 w-4 text-emerald-300" />
                Copied Code
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copy Code
              </>
            )}
          </Button>
        )}
      </div>
    </TavernDialog>
  )
}
