import { useState } from 'react'
import { Button } from '@/shared/components/Button'
import { Dialog } from '@/shared/components/Dialog'
import { correctionReasonLength } from '../correctionIntents'
import type { DecisionTarget } from '../types'

type CorrectionDialogProps = {
  target: DecisionTarget
  status: 'confirmed' | 'dismissed'
  stale: boolean
  processing: boolean
  online: boolean
  onClose: () => void
  onConfirm: (target: DecisionTarget, reason: string) => void
}

export function CorrectionDialog({
  target,
  status,
  stale,
  processing,
  online,
  onClose,
  onConfirm,
}: CorrectionDialogProps) {
  const [reason, setReason] = useState('')
  const length = correctionReasonLength(reason)
  const valid = length > 0 && length <= 1000
  return (
    <Dialog
      title="Corregir decisión"
      onClose={() => {
        if (!processing) onClose()
      }}
    >
      <p className="text-sm text-neutral-700">
        La incidencia volverá a pendiente para una nueva revisión. La decisión
        anterior se conservará en el historial.
      </p>
      <p className="text-sm font-semibold text-neutral-900">
        {status === 'confirmed' ? 'Confirmada' : 'Descartada'} → Pendiente
      </p>
      <label
        htmlFor="correction-reason"
        className="text-sm font-semibold text-neutral-900"
      >
        Motivo de corrección
      </label>
      <textarea
        id="correction-reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Describe el motivo por el que se requiere una nueva revisión..."
        aria-describedby="correction-count"
        aria-invalid={length > 1000}
        disabled={processing}
        className="min-h-28 w-full rounded-xl border border-neutral-200 p-3 text-sm text-neutral-900"
      />
      <p id="correction-count" className="text-xs text-neutral-500">
        {length}/1000 caracteres. El motivo no puede estar vacío.
      </p>
      {length > 1000 ? (
        <p role="alert" className="text-sm text-danger-600">
          El motivo no puede superar 1000 caracteres.
        </p>
      ) : null}
      {stale ? (
        <p role="alert" className="text-sm text-danger-600">
          La incidencia cambió. Cierra el diálogo y revisa la información actual
          antes de continuar.
        </p>
      ) : null}
      {!online ? (
        <p role="status" className="text-sm text-danger-600">
          Se necesita conexión para corregir la decisión.
        </p>
      ) : null}
      <div className="flex gap-3">
        <Button variant="secondary" disabled={processing} onClick={onClose}>
          Cancelar
        </Button>
        <Button
          disabled={!valid || stale || processing || !online}
          onClick={() => onConfirm(target, reason.trim())}
        >
          {processing ? 'Procesando…' : 'Devolver a pendiente'}
        </Button>
      </div>
    </Dialog>
  )
}
