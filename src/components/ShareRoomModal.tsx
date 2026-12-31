import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'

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
  const dialogRef = useRef<HTMLDialogElement | null>(null)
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
    const dialog = dialogRef.current
    if (!dialog) return

    if (open && roomCode) {
      if (!dialog.open) {
        dialog.showModal()
      }
    } else if (dialog.open) {
      dialog.close()
    }
  }, [open, roomCode])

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
        title: `Chess PWA — Room ${roomCode}`,
        text: `Join my chess room (${roomCode}) to play or spectate!`,
        url: inviteUrl,
      })
    } catch {
      // User dismissed share sheet
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="share-modal"
      aria-labelledby="share-modal-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose()
        }
      }}
    >
      <div className="share-modal-card">
        <div className="drawer-header">
          <h2 id="share-modal-title">Share Room</h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close share dialog"
            autoFocus
          >
            ✕
          </button>
        </div>

        <div className="share-modal-body">
          <p className="coach-hint">
            Scan the QR code or share the link so friends can join to play or
            spectate and challenge the winner.
          </p>

          {qrDataUrl && (
            <div className="qr-frame">
              <img
                src={qrDataUrl}
                alt={`QR code for room ${roomCode ?? ''}`}
                width={200}
                height={200}
              />
            </div>
          )}

          <div className="share-code-box">
            <span className="panel-meta">Room Code</span>
            <strong className="room-code-display">{roomCode}</strong>
          </div>

          <input
            type="text"
            className="room-code-input"
            value={inviteUrl}
            readOnly
            aria-label="Invite URL"
            onFocus={(e) => e.currentTarget.select()}
          />

          <div className="share-actions">
            {canNativeShare && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleNativeShare()}
              >
                Share...
              </button>
            )}
            <button
              type="button"
              className={`btn ${canNativeShare ? 'btn-secondary' : 'btn-primary'}`}
              onClick={() => void copyText(inviteUrl, 'link')}
            >
              {copiedState === 'link' ? 'Copied Link!' : 'Copy Link'}
            </button>
            {roomCode && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void copyText(roomCode, 'code')}
              >
                {copiedState === 'code' ? 'Copied Code!' : 'Copy Code'}
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  )
}
