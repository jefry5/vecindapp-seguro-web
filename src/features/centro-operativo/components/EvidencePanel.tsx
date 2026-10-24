import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { describeEventType } from '@/shared/eventCatalog'
import { DISCARD_REASONS } from '../eventCatalog'
import type { EventDetail, EvidenceAccess } from '../types'

type EvidencePanelProps = {
  event: EventDetail
  evidence: EvidenceAccess | null
  evidenceError?: string
  /** Reintenta EVT-EVIDENCE: solo tiene sentido cuando el estado es "available" pero la petición falló. */
  onRetryEvidence: () => void
  /** Reintenta EVT-GET: para "processing"/"unavailable", donde hay que volver a comprobar el evento, no la evidencia. */
  onRetryEvent: () => void
  onDecide: (
    outcome: 'confirmed' | 'dismissed',
    extra?: { reason?: string; observation?: string },
  ) => Promise<void>
  deciding: boolean
  decideError?: string
  online: boolean
  /** "/centro" o "/historial" según de dónde se entró al detalle. */
  backHref: string
  className?: string
}

// Figma: Evidence / Workspace (538:968 desktop, 538:18702 móvil) y
// Dialog "09 · Motivo de descarte" (539:17746).
export function EvidencePanel({
  event,
  evidence,
  evidenceError,
  onRetryEvidence,
  onRetryEvent,
  onDecide,
  deciding,
  decideError,
  online,
  backHref,
  className,
}: EvidencePanelProps) {
  const [discardOpen, setDiscardOpen] = useState(false)
  const discardTriggerRef = useRef<HTMLButtonElement>(null)
  const canDecide =
    event.review_status === 'pending' && online && !deciding && !discardOpen

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && canDecide) {
        e.preventDefault()
        void onDecide('confirmed')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [canDecide, onDecide])

  function closeDiscard() {
    setDiscardOpen(false)
    discardTriggerRef.current?.focus()
  }

  return (
    <section
      className={`flex w-full flex-1 flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-5 ${className ?? ''}`}
      aria-label="Evidencia e incidencia"
    >
      <Link
        to={backHref}
        className="text-sm font-semibold text-brand-700 lg:hidden"
      >
        ← Volver a incidencias
      </Link>
      <div className="flex items-center gap-3 rounded-lg bg-danger-50 p-3">
        <div className="flex flex-1 flex-col gap-0.5">
          <p className="text-xs font-semibold text-danger-600">
            {event.review_status === 'pending'
              ? 'URGENTE · NUEVA'
              : event.review_status.toUpperCase()}
          </p>
          <p className="text-2xl font-semibold text-neutral-900">
            {describeEventType(event.type)}
          </p>
          <p className="text-[13px] text-neutral-500">
            {event.id} · {new Date(event.occurred_at).toLocaleString('es-PE')}
          </p>
        </div>
      </div>

      <EvidenceMedia
        status={event.evidence?.status ?? null}
        evidence={evidence}
        error={evidenceError}
        onRetryEvent={onRetryEvent}
        onRetryEvidence={onRetryEvidence}
      />

      {!online ? (
        <p role="status" className="text-[13px] text-danger-600">
          Sin conexión: las decisiones requieren conexión. Reconéctate para
          confirmar o descartar.
        </p>
      ) : null}
      {decideError ? (
        <p role="alert" className="text-[13px] text-danger-600">
          {decideError}
        </p>
      ) : null}

      <div className="mt-auto flex flex-col gap-2 border-t border-neutral-200 pt-3">
        {event.review_status === 'pending' ? (
          <>
            <p className="text-xs font-semibold text-neutral-500">
              Decisión del caso · Ctrl+Enter
            </p>
            <div className="flex justify-end gap-3">
              <button
                ref={discardTriggerRef}
                type="button"
                disabled={!canDecide}
                onClick={() => setDiscardOpen(true)}
                className="h-11 rounded-xl border border-neutral-200 bg-white px-4 text-sm font-semibold text-neutral-900 disabled:opacity-50"
              >
                Descartar
              </button>
              <button
                type="button"
                disabled={!canDecide}
                onClick={() => void onDecide('confirmed')}
                className="h-11 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Confirmar y avisar
              </button>
            </div>
          </>
        ) : (
          <p role="status" className="text-sm text-neutral-700">
            {event.review_status === 'confirmed'
              ? 'Incidencia confirmada.'
              : 'Incidencia descartada.'}
            {event.decision
              ? ` Decidido por ${event.decision.actor_name}.`
              : ''}
          </p>
        )}
      </div>

      {discardOpen ? (
        <DiscardDialog
          eventLabel={`${describeEventType(event.type)} · ${event.id}`}
          onCancel={closeDiscard}
          onConfirm={(reason, observation) => {
            setDiscardOpen(false)
            void onDecide('dismissed', { reason, observation })
          }}
        />
      ) : null}
    </section>
  )
}

function EvidenceMedia({
  status,
  evidence,
  error,
  onRetryEvent,
  onRetryEvidence,
}: {
  status: 'available' | 'unavailable' | 'processing' | null
  evidence: EvidenceAccess | null
  error?: string
  onRetryEvent: () => void
  onRetryEvidence: () => void
}) {
  if (!status) {
    return (
      <p className="rounded-lg bg-midnight-900 p-8 text-center text-sm text-white">
        Este evento no tiene evidencia asociada.
      </p>
    )
  }
  if (status === 'processing') {
    return (
      <p
        role="status"
        className="rounded-lg bg-midnight-900 p-8 text-center text-sm text-white"
      >
        Clip en análisis. Vuelve a intentarlo en unos segundos.
      </p>
    )
  }
  if (status === 'unavailable') {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg bg-midnight-900 p-8 text-center text-white">
        <p className="text-sm">Video no disponible.</p>
        <button
          type="button"
          onClick={onRetryEvent}
          className="h-11 rounded-xl border border-white/40 px-4 text-sm font-semibold"
        >
          Reintentar
        </button>
      </div>
    )
  }
  if (error) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg bg-midnight-900 p-8 text-center text-white">
        <p role="alert" className="text-sm">
          {error}
        </p>
        <button
          type="button"
          onClick={onRetryEvidence}
          className="h-11 rounded-xl border border-white/40 px-4 text-sm font-semibold"
        >
          Reintentar
        </button>
      </div>
    )
  }
  if (!evidence) {
    return (
      <p
        role="status"
        className="rounded-lg bg-midnight-900 p-8 text-center text-sm text-white"
      >
        Cargando evidencia…
      </p>
    )
  }
  return (
    <video
      key={evidence.evidence_id}
      src={evidence.media_url}
      controls
      className="aspect-video w-full rounded-lg bg-midnight-900"
    >
      Tu navegador no admite reproducción de video.
    </video>
  )
}

function DiscardDialog({
  eventLabel,
  onCancel,
  onConfirm,
}: {
  eventLabel: string
  onCancel: () => void
  onConfirm: (reason: string, observation?: string) => void
}) {
  const [reason, setReason] = useState<string>()
  const [observation, setObservation] = useState('')
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onCancel])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/40 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex w-full max-w-[480px] flex-col gap-4 rounded-xl border border-neutral-200 bg-white p-6 outline-none"
      >
        <p id={titleId} className="text-[22px] font-semibold text-neutral-900">
          Descartar incidencia
        </p>
        <p className="text-base font-semibold text-neutral-900">{eventLabel}</p>
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Motivo del descarte</legend>
          {DISCARD_REASONS.map((option) => (
            <label
              key={option.code}
              className={`flex min-h-13 cursor-pointer items-center gap-3 rounded-lg border p-3 ${
                reason === option.code
                  ? 'border-brand-700 bg-brand-50'
                  : 'border-neutral-200 bg-white'
              }`}
            >
              <input
                type="radio"
                name="discard-reason"
                value={option.code}
                checked={reason === option.code}
                onChange={() => setReason(option.code)}
                className="size-5"
              />
              <span className="text-sm text-neutral-900">{option.label}</span>
            </label>
          ))}
        </fieldset>
        <label className="flex flex-col gap-1.5">
          <span className="text-[15px] font-semibold text-midnight-900">
            Observación (opcional)
          </span>
          <input
            type="text"
            value={observation}
            onChange={(event) => setObservation(event.target.value)}
            className="h-[52px] w-full rounded-xl border border-neutral-200 px-4 text-[15px]"
          />
        </label>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="h-11 rounded-xl border border-neutral-200 bg-white px-4 text-sm font-semibold text-neutral-900"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!reason}
            onClick={() =>
              reason && onConfirm(reason, observation || undefined)
            }
            className="h-11 flex-1 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            Registrar descarte
          </button>
        </div>
      </div>
    </div>
  )
}
