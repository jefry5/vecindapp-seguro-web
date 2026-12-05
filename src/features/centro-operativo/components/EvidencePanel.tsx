import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { Link } from 'react-router'
import { describeEventType } from '@/shared/eventCatalog'
import { Dialog } from '@/shared/components/Dialog'
import { Button } from '@/shared/components/Button'
import {
  ArrowRightIcon,
  CheckCircleIcon,
  XCircleIcon,
} from '@/shared/components/icons'
import { CorrectionDialog } from './CorrectionDialog'
import type { CorrectionIntent } from '../correctionIntents'
import type { DecisionIntent } from '../decisionIntents'
import {
  DISCARD_REASONS,
  describeDiscardReason,
  formatDateTime,
  type DiscardReason,
  type StatusFilter,
} from '../eventCatalog'
import type { DecisionTarget, EventDetail, EvidenceAccess } from '../types'
import { StatusFilterDropdown } from './StatusFilterDropdown'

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
    target: DecisionTarget,
    extra?: { reason?: DiscardReason; observation?: string },
  ) => Promise<void>
  correcting: boolean
  correctionError?: string
  uncertainCorrection?: CorrectionIntent
  onCorrect: (target: DecisionTarget, reason: string) => Promise<void>
  onRetryCorrection: () => void
  deciding: boolean
  decideError?: string
  /** Decisión de esta incidencia cuyo resultado se desconoce. */
  uncertainIntent?: DecisionIntent
  onRetryUncertain: () => void
  /** Solo consulta el estado: nunca libera la incidencia para otra decisión. */
  onCheckUncertain: () => void
  online: boolean
  /** Flechas a la pendiente anterior/siguiente: Centro no tiene bandeja a la
   * que volver, así que la navegación vive aquí, junto al video. */
  navigation: {
    previousHref: string | null
    nextHref: string | null
    label: string
  }
  /** Filtro de tipo de alerta: vive aquí, junto a las flechas que recorren
   * ese mismo conjunto (antes estaba suelto arriba de la pantalla). */
  filter: StatusFilter
  onFilterChange: (next: StatusFilter) => void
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
  correcting,
  correctionError,
  uncertainCorrection,
  onCorrect,
  onRetryCorrection,
  decideError,
  uncertainIntent,
  onRetryUncertain,
  onCheckUncertain,
  online,
  navigation,
  filter,
  onFilterChange,
  className,
}: EvidencePanelProps) {
  const [correctionTarget, setCorrectionTarget] = useState<
    (DecisionTarget & { status: 'confirmed' | 'dismissed' }) | null
  >(null)
  const correctionTriggerRef = useRef<HTMLButtonElement>(null)
  const [discardOpen, setDiscardOpen] = useState(false)
  const discardTriggerRef = useRef<HTMLButtonElement>(null)
  // Incidencia y versión para las que se abrió el diálogo de confirmación.
  const [confirmTarget, setConfirmTarget] = useState<DecisionTarget | null>(
    null,
  )
  const confirmTriggerRef = useRef<HTMLButtonElement>(null)
  const [wasDeciding, setWasDeciding] = useState(deciding)

  // El diálogo se cierra durante el render si la incidencia ya no es la que
  // se le mostró al operador, o al terminar la operación, para que el
  // resultado se vea en el panel.
  if (
    confirmTarget &&
    (confirmTarget.eventId !== event.id ||
      confirmTarget.version !== event.version ||
      event.review_status !== 'pending')
  ) {
    setConfirmTarget(null)
  }
  if (wasDeciding !== deciding) {
    setWasDeciding(deciding)
    if (!deciding) setConfirmTarget(null)
  }

  const confirmOpen = confirmTarget !== null
  const canDecide =
    event.review_status === 'pending' &&
    online &&
    !deciding &&
    !discardOpen &&
    !confirmOpen &&
    !uncertainIntent &&
    !uncertainCorrection &&
    !correcting

  // Tras cerrar: el botón ya se volvió a habilitar y puede recibir el foco.
  const confirmWasOpenRef = useRef(false)
  useEffect(() => {
    if (confirmWasOpenRef.current && !confirmOpen) {
      confirmTriggerRef.current?.focus()
    }
    confirmWasOpenRef.current = confirmOpen
  }, [confirmOpen])

  function closeDiscard() {
    setDiscardOpen(false)
    discardTriggerRef.current?.focus()
  }

  return (
    <section
      className={`flex w-full flex-1 flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm ${className ?? ''}`}
      aria-label="Evidencia e incidencia"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-neutral-50 px-1.5 py-1">
          <NavArrow
            href={navigation.previousHref}
            label="Alerta anterior"
            flip
          />
          <p className="px-1 text-center text-sm font-semibold whitespace-nowrap text-neutral-900">
            {navigation.label}
          </p>
          <NavArrow href={navigation.nextHref} label="Siguiente alerta" />
        </div>
        <StatusFilterDropdown value={filter} onChange={onFilterChange} />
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
      {correctionError ? (
        <p role="alert" className="text-[13px] text-danger-600">
          {correctionError}
        </p>
      ) : null}
      {uncertainCorrection ? (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-lg bg-danger-50 p-3"
        >
          <p className="text-sm text-danger-600">
            No se pudo confirmar el resultado de la corrección. El estado actual
            por sí solo no identifica quién la realizó. Puedes reintentar la
            misma operación.
          </p>
          <Button
            variant="secondary"
            disabled={correcting || !online}
            onClick={onRetryCorrection}
          >
            Reintentar la misma corrección
          </Button>
        </div>
      ) : null}
      {decideError ? (
        <p role="alert" className="text-[13px] text-danger-600">
          {decideError}
        </p>
      ) : null}
      {uncertainIntent ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg bg-danger-50 p-3"
        >
          <p className="text-[13px] text-danger-600">
            No se pudo determinar si la decisión de{' '}
            {describeIntent(uncertainIntent)} sobre {uncertainIntent.eventId}{' '}
            fue registrada. Puedes comprobar su estado o reintentar la misma
            operación.
          </p>
          <p className="text-[13px] text-danger-600">
            No es seguro registrar una decisión diferente mientras el resultado
            anterior siga sin confirmarse.
          </p>
          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="button"
              disabled={deciding || !online}
              onClick={onCheckUncertain}
              className="h-11 rounded-xl border border-neutral-200 bg-white px-4 text-sm font-semibold text-neutral-900 outline-none hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:pointer-events-none disabled:opacity-50"
            >
              Comprobar estado
            </button>
            <button
              type="button"
              disabled={deciding || !online}
              onKeyDown={ignoreModifiedEnter}
              onClick={onRetryUncertain}
              className="h-11 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white shadow-sm outline-none hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none"
            >
              Comprobar y reintentar
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-auto flex flex-col gap-2 border-t border-neutral-200 pt-3">
        {event.review_status === 'pending' ? (
          <>
            <p className="text-xs font-semibold text-neutral-500">
              Decisión del caso
            </p>
            <div className="flex flex-col gap-2 rounded-xl bg-neutral-50 p-2 sm:flex-row sm:justify-end">
              <button
                ref={discardTriggerRef}
                type="button"
                disabled={!canDecide}
                onClick={() => setDiscardOpen(true)}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-4 text-sm font-semibold text-neutral-900 outline-none hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:pointer-events-none disabled:opacity-50"
              >
                <XCircleIcon className="size-4.5 text-danger-600" />
                Descartar
              </button>
              <button
                ref={confirmTriggerRef}
                type="button"
                disabled={!canDecide}
                onKeyDown={ignoreModifiedEnter}
                onClick={() =>
                  setConfirmTarget({
                    eventId: event.id,
                    version: event.version,
                  })
                }
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white shadow-sm outline-none hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none"
              >
                <CheckCircleIcon className="size-4.5" />
                Confirmar y avisar
              </button>
            </div>
          </>
        ) : (
          <div role="status" className="flex flex-col gap-1">
            <p className="flex items-center gap-1.5 text-sm text-neutral-700">
              {event.review_status === 'confirmed' ? (
                <CheckCircleIcon className="size-4 shrink-0 text-success-600" />
              ) : (
                <XCircleIcon className="size-4 shrink-0 text-neutral-500" />
              )}
              {event.review_status === 'confirmed'
                ? 'Incidencia confirmada.'
                : 'Incidencia descartada.'}
              {event.decision
                ? ` Decidido por ${event.decision.actor_name}${
                    formatDateTime(event.decision.decided_at)
                      ? ` el ${formatDateTime(event.decision.decided_at)}`
                      : ''
                  }.`
                : ''}
            </p>
            {event.decision?.reason ? (
              <p className="text-sm text-neutral-700">
                Motivo: {describeDiscardReason(event.decision.reason)}
              </p>
            ) : null}
            {event.decision?.observation ? (
              <p className="text-sm break-words whitespace-pre-line text-neutral-700">
                Observación: {event.decision.observation}
              </p>
            ) : null}
            <button
              ref={correctionTriggerRef}
              type="button"
              className="h-11 self-start rounded-xl bg-neutral-50 px-5 text-sm font-semibold text-neutral-700 outline-none hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-brand-600 disabled:opacity-50"
              disabled={
                !online ||
                correcting ||
                deciding ||
                Boolean(uncertainCorrection)
              }
              onClick={() =>
                setCorrectionTarget({
                  eventId: event.id,
                  version: event.version,
                  status:
                    event.review_status === 'confirmed'
                      ? 'confirmed'
                      : 'dismissed',
                })
              }
            >
              Corregir decisión
            </button>
          </div>
        )}
      </div>

      {correctionTarget ? (
        <CorrectionDialog
          target={correctionTarget}
          status={correctionTarget.status}
          stale={
            event.id !== correctionTarget.eventId ||
            event.version !== correctionTarget.version ||
            event.review_status !== correctionTarget.status
          }
          processing={correcting}
          online={online}
          onClose={() => {
            setCorrectionTarget(null)
            correctionTriggerRef.current?.focus()
          }}
          onConfirm={(target, reason) => {
            void onCorrect(target, reason).then(() => setCorrectionTarget(null))
          }}
        />
      ) : null}
      {discardOpen ? (
        <DiscardDialog
          eventLabel={`${describeEventType(event.type)} · ${event.business.name}`}
          onCancel={closeDiscard}
          onConfirm={(reason, observation) => {
            setDiscardOpen(false)
            void onDecide(
              'dismissed',
              { eventId: event.id, version: event.version },
              { reason, observation },
            )
          }}
        />
      ) : null}

      {confirmTarget ? (
        <ConfirmDialog
          eventLabel={`${describeEventType(event.type)} · ${event.business.name}`}
          deciding={deciding}
          online={online}
          onCancel={() => setConfirmTarget(null)}
          onConfirm={() => void onDecide('confirmed', confirmTarget)}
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
          className="h-11 rounded-xl border border-white/40 px-4 text-sm font-semibold outline-none hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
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
          className="h-11 rounded-xl border border-white/40 px-4 text-sm font-semibold outline-none hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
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
  return <EvidenceVideo key={evidence.evidence_id} evidence={evidence} />
}

// Motivo por el que no tiene sentido entregar la evidencia al reproductor.
// `canPlayType` solo descarta lo que el navegador sabe imposible: el contrato
// no incluye el códec, así que para "video/mp4" responde "maybe".
function unplayableReason(evidence: EvidenceAccess): string | null {
  let url: URL
  try {
    url = new URL(evidence.media_url)
  } catch {
    return 'La evidencia no tiene una dirección de video válida.'
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return 'La evidencia no tiene una dirección de video válida.'
  }
  if (
    typeof evidence.media_type !== 'string' ||
    !evidence.media_type.startsWith('video/')
  ) {
    return 'La evidencia no es un video y no se puede reproducir aquí.'
  }
  if (document.createElement('video').canPlayType(evidence.media_type) === '') {
    return 'Este navegador no admite el formato de esta evidencia.'
  }
  return null
}

// MEDIA_ERR_SRC_NOT_SUPPORTED cubre tanto un archivo inaccesible como un
// códec no soportado: el navegador no los distingue de forma estándar.
function describeMediaError(error: MediaError | null): string | null {
  switch (error?.code) {
    case MediaError.MEDIA_ERR_ABORTED:
      return null
    case MediaError.MEDIA_ERR_NETWORK:
      return 'Se interrumpió la descarga del video. Comprueba la conexión y vuelve a intentarlo.'
    case MediaError.MEDIA_ERR_DECODE:
      return 'El video está dañado o este navegador no pudo decodificarlo.'
    default:
      return 'Este navegador no puede reproducir el video: el archivo no está disponible o su formato no es compatible.'
  }
}

function EvidenceVideo({ evidence }: { evidence: EvidenceAccess }) {
  const [attempt, setAttempt] = useState(0)
  const [playback, setPlayback] = useState<'loading' | 'ready'>('loading')
  const [failure, setFailure] = useState<string>()
  const problem = unplayableReason(evidence)

  if (problem || failure) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg bg-midnight-900 p-8 text-center text-white">
        <p role="alert" className="text-sm">
          {problem ?? failure}
        </p>
        {problem ? null : (
          <button
            type="button"
            onClick={() => {
              setFailure(undefined)
              setPlayback('loading')
              setAttempt((a) => a + 1)
            }}
            className="h-11 rounded-xl border border-white/40 px-4 text-sm font-semibold outline-none hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Reintentar
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="relative">
      <PlayableVideo
        key={attempt}
        src={evidence.media_url}
        onReady={() => setPlayback('ready')}
        onFailure={(error) => {
          const message = describeMediaError(error)
          if (message) setFailure(message)
        }}
      />
      {playback === 'loading' ? (
        <p
          role="status"
          className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-white"
        >
          Cargando video…
        </p>
      ) : null}
    </div>
  )
}

function PlayableVideo({
  src,
  onReady,
  onFailure,
}: {
  src: string
  onReady: () => void
  onFailure: (error: MediaError | null) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)

  // La fuente se asigna y se suelta en el mismo efecto: al desmontar, el
  // navegador deja de descargar el clip de una incidencia que ya no está en
  // pantalla. Con `src` como prop, el desmontaje simulado de StrictMode lo
  // borraría sin que React volviera a ponerlo. Antes de pintar, para que no
  // haya un fotograma con el reproductor sin fuente.
  useLayoutEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.src = src
    return () => {
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
  }, [src])

  return (
    <video
      ref={videoRef}
      controls
      preload="metadata"
      onLoadedMetadata={onReady}
      onError={(e) => onFailure(e.currentTarget.error)}
      className="aspect-video w-full rounded-lg bg-midnight-900"
    >
      Tu navegador no admite reproducción de video.
    </video>
  )
}

function NavArrow({
  href,
  label,
  flip,
}: {
  href: string | null
  label: string
  flip?: boolean
}) {
  const className = `flex size-7 items-center justify-center rounded-lg text-neutral-700 outline-none hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:pointer-events-none disabled:opacity-30`
  const icon = (
    <ArrowRightIcon className={`size-3.5 ${flip ? 'rotate-180' : ''}`} />
  )
  if (!href) {
    return (
      <button type="button" disabled aria-label={label} className={className}>
        {icon}
      </button>
    )
  }
  return (
    <Link to={href} aria-label={label} title={label} className={className}>
      {icon}
    </Link>
  )
}

function describeIntent(intent: DecisionIntent): string {
  if (intent.outcome === 'confirmed') return 'confirmar'
  const reason = DISCARD_REASONS.find((r) => r.code === intent.reason)
  return reason ? `descartar (${reason.label})` : 'descartar'
}

// El navegador activa un botón enfocado también con Ctrl/Cmd+Enter: sin esto,
// el atajo retirado seguiría confirmando desde el foco.
function ignoreModifiedEnter(e: KeyboardEvent<HTMLButtonElement>) {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.preventDefault()
}

function ConfirmDialog({
  eventLabel,
  deciding,
  online,
  onCancel,
  onConfirm,
}: {
  eventLabel: string
  deciding: boolean
  online: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <Dialog title="Confirmar incidencia" onClose={onCancel}>
      <p className="text-base font-semibold text-neutral-900">{eventLabel}</p>
      <p className="text-sm text-neutral-900">
        ¿Deseas confirmar la incidencia seleccionada? Esta acción registrará una
        decisión y podría generar una notificación.
      </p>
      {deciding ? (
        <p role="status" className="text-[13px] text-neutral-700">
          Enviando la decisión. Cerrar esta ventana no la cancela.
        </p>
      ) : !online ? (
        <p role="status" className="text-[13px] text-danger-600">
          Sin conexión: las decisiones requieren conexión.
        </p>
      ) : null}
      <div className="flex gap-3">
        <Button variant="secondary" onClick={onCancel}>
          {deciding ? 'Cerrar' : 'Cancelar'}
        </Button>
        <Button
          disabled={deciding || !online}
          onKeyDown={ignoreModifiedEnter}
          onClick={onConfirm}
          className="disabled:opacity-50"
        >
          {deciding ? 'Confirmando…' : 'Confirmar incidencia'}
        </Button>
      </div>
    </Dialog>
  )
}

function DiscardDialog({
  eventLabel,
  onCancel,
  onConfirm,
}: {
  eventLabel: string
  onCancel: () => void
  onConfirm: (reason: DiscardReason, observation?: string) => void
}) {
  const [reason, setReason] = useState<DiscardReason>()
  const [observation, setObservation] = useState('')

  return (
    <Dialog title="Descartar incidencia" onClose={onCancel}>
      <p className="text-base font-semibold text-neutral-900">{eventLabel}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Motivo del descarte</legend>
        {DISCARD_REASONS.map((option) => (
          <label
            key={option.code}
            className={`flex min-h-13 cursor-pointer items-center gap-3 rounded-lg border p-3 ${
              reason === option.code
                ? 'border-brand-700 bg-brand-50'
                : 'border-neutral-200 bg-white hover:border-neutral-300 hover:bg-neutral-50'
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
          className="h-[52px] w-full rounded-xl border border-neutral-200 px-4 text-[15px] hover:border-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        />
      </label>
      <div className="flex gap-3">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          disabled={!reason}
          onClick={() => reason && onConfirm(reason, observation || undefined)}
        >
          Registrar descarte
        </Button>
      </div>
    </Dialog>
  )
}
