import * as React from 'react'
import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'

interface TavernDialogProps {
  open: boolean
  onClose: () => void
  ariaLabelledBy?: string
  ariaLabel?: string
  className?: string
  children: React.ReactNode
}

/**
 * Accessible modal dialog built on the native <dialog> element with
 * showModal(), closedby="any" light-dismiss, and Safari pointer fallback.
 */
export function TavernDialog({
  open,
  onClose,
  ariaLabelledBy,
  ariaLabel,
  className,
  children,
}: TavernDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      if (!dialog.open) {
        dialog.showModal()
      }
    } else if (dialog.open) {
      dialog.close()
    }
  }, [open])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const handleClose = () => {
      dialog.returnValue = ''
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

  return (
    <dialog
      ref={dialogRef}
      className={cn('tavern-dialog', className)}
      aria-labelledby={ariaLabelledBy}
      aria-label={ariaLabel}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {children}
    </dialog>
  )
}
