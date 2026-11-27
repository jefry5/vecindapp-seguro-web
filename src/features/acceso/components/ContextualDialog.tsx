import { useEffect, useId, useRef } from 'react'
import { Button } from '@/shared/components/Button'

type ContextualDialogProps = {
  title: string
  message: string
  onClose: () => void
  retryLabel?: string
  onRetry?: () => void
}

/**
 * Figma: "04 · Aviso contextual" (nodo 539:17838 y equivalentes). Solo
 * define el título "Aviso" y el texto de ejemplo "Cambios guardados"; el
 * copy real para sesión expirada, permisos insuficientes o servicio no
 * disponible no está confirmado en el diseño — se pasa por props.
 */
export function ContextualDialog({
  title,
  message,
  onClose,
  retryLabel,
  onRetry,
}: ContextualDialogProps) {
  const titleId = useId()
  const descriptionId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div className="animate-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/50 p-4 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        className="animate-dialog-content flex w-full max-w-[358px] flex-col gap-4 rounded-xl border border-neutral-200 bg-white p-4 shadow-xl outline-none"
      >
        <p
          id={titleId}
          className="text-[22px] leading-[28px] font-semibold text-neutral-900"
        >
          {title}
        </p>
        <p
          id={descriptionId}
          className="text-xs leading-[17px] text-neutral-900"
        >
          {message}
        </p>
        <div className="flex min-h-[44px] w-full gap-2">
          <Button variant="primary" onClick={onClose}>
            Cerrar
          </Button>
          {onRetry && retryLabel ? (
            <Button
              variant="secondary"
              fullWidth={false}
              className="w-[150px]"
              onClick={onRetry}
            >
              {retryLabel}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
