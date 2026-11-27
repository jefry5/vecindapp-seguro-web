import { useEffect, useId, useRef, type ReactNode } from 'react'

type DialogProps = {
  title: string
  onClose: () => void
  children: ReactNode
  maxWidthClassName?: string
}

/**
 * Patrón "Dialog / Content" de Figma (backdrop + tarjeta blanca redondeada):
 * usado por acceso (Aviso contextual), centro-operativo (Motivo de
 * descarte) y cuenta/avisos (Mi cuenta, Preferencias, Ayuda, Conexión,
 * Avisos). Gestiona foco al abrir y cierre con Escape, según AGENTS.md.
 */
export function Dialog({
  title,
  onClose,
  children,
  maxWidthClassName = 'max-w-[480px]',
}: DialogProps) {
  const titleId = useId()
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
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`animate-dialog-content flex max-h-[85vh] w-full ${maxWidthClassName} flex-col gap-4 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-6 shadow-xl outline-none`}
      >
        <p id={titleId} className="text-[22px] font-semibold text-neutral-900">
          {title}
        </p>
        {children}
      </div>
    </div>
  )
}
