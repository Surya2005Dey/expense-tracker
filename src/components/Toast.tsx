import { useEffect, useRef, useState } from 'react'

export interface ToastState {
  id: number
  message: string
  undo?: () => Promise<unknown>
}

export function Toast({ toast, onClose }: { toast: ToastState | null; onClose: () => void }) {
  // The message stays while the pointer or the keyboard is on it.
  const [heldId, setHeldId] = useState<number | null>(null)
  const held = toast !== null && heldId === toast.id
  const undoRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!toast || held) return
    const timer = setTimeout(onClose, toast.undo ? 10_000 : 6000)
    return () => clearTimeout(timer)
  }, [toast, held, onClose])

  // Deleting removes the button that had focus. Put it on Undo, so keyboard users can reach it.
  useEffect(() => {
    if (!toast?.undo) return
    const timer = setTimeout(() => {
      if (document.activeElement === document.body) undoRef.current?.focus({ preventScroll: true })
    }, 150)
    return () => clearTimeout(timer)
  }, [toast])

  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toast && (
        <div
          className="toast"
          onMouseEnter={() => setHeldId(toast.id)}
          onMouseLeave={() => setHeldId(null)}
          onFocus={(event) => event.target.matches(':focus-visible') && setHeldId(toast.id)}
          onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setHeldId(null)}
        >
          <span>{toast.message}</span>
          {toast.undo && (
            <button
              ref={undoRef}
              type="button"
              onClick={() => {
                void toast.undo?.()
                onClose()
              }}
            >
              Undo
            </button>
          )}
          <button type="button" aria-label="Dismiss" onClick={onClose}>
            ×
          </button>
        </div>
      )}
    </div>
  )
}
