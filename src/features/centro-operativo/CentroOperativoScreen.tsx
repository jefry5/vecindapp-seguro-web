import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useOperatorSession } from '@/shared/context/OperatorSessionContext'
import { ApiError, describeApiError } from '@/shared/api/httpClient'
import { Dialog } from '@/shared/components/Dialog'
import { Button } from '@/shared/components/Button'
import { ContextPanel } from './components/ContextPanel'
import { EvidencePanel } from './components/EvidencePanel'
import { QueuePanel } from './components/QueuePanel'
import { decide, getEvent, getEvidenceAccess, listEvents } from './api'
import type {
  ActivityEntry,
  EventDetail,
  EventSummary,
  EvidenceAccess,
  ReviewStatus,
} from './types'

type QueueFilter = 'all' | 'pending' | 'history'
type HistoryStatus = 'all' | 'confirmed' | 'dismissed'

// EVT-LIST no ofrece un filtro "no pendiente": para Historial se pagina
// localmente hasta juntar un lote razonable o agotar el cursor.
const HISTORY_PAGE_TARGET = 20
const HISTORY_MAX_PAGES = 5

type CentroOperativoScreenProps = {
  /** /historial entra directo al filtro de historial (639:2928 en Figma). */
  defaultFilter?: QueueFilter
}

// Figma: 02 · INCIDENCIAS — Cola y revisión (639:2926) y 04 · HISTORIAL —
// Búsqueda y estados (639:2928): mismo layout de 3 columnas, filtro
// "Historial" ya seleccionado y sin acciones de decisión. Layout de 3
// columnas desde `lg` (1024px, igual en tablet y desktop); en móvil es
// maestro-detalle (cola o detalle, nunca ambos a la vez, según
// docs/producto.md).
export function CentroOperativoScreen({
  defaultFilter = 'all',
}: CentroOperativoScreenProps) {
  const { eventId } = useParams<{ eventId?: string }>()
  const navigate = useNavigate()
  const { online, onSessionExpired } = useOperatorSession()

  const [events, setEvents] = useState<EventSummary[]>([])
  const [queueLoading, setQueueLoading] = useState(true)
  const [queueError, setQueueError] = useState<string>()
  const [filter, setFilter] = useState<QueueFilter>(defaultFilter)
  const [query, setQuery] = useState('')
  const [historyStatus, setHistoryStatus] = useState<HistoryStatus>('all')
  const [historyStatusDialogOpen, setHistoryStatusDialogOpen] = useState(false)

  const [detail, setDetail] = useState<EventDetail | null>(null)
  const [activity, setActivity] = useState<ActivityEntry[]>([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string>()
  const [detailRefreshToken, setDetailRefreshToken] = useState(0)

  const [evidence, setEvidence] = useState<EvidenceAccess | null>(null)
  const [evidenceError, setEvidenceError] = useState<string>()
  const [evidenceRequestToken, setEvidenceRequestToken] = useState(0)

  const [deciding, setDeciding] = useState(false)
  const [decideError, setDecideError] = useState<string>()

  // EVT-LIST. El reset de loading/error se difiere a un microtask: llamar
  // setState de forma síncrona en el cuerpo del efecto dispara un render en
  // cascada durante el commit (react-hooks/set-state-in-effect).
  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (cancelled) return
      setQueueLoading(true)
      setQueueError(undefined)
    })

    async function run() {
      if (filter === 'history') {
        const wanted: ReviewStatus[] =
          historyStatus === 'all' ? ['confirmed', 'dismissed'] : [historyStatus]
        const collected: EventSummary[] = []
        let cursor: string | undefined
        for (let page = 0; page < HISTORY_MAX_PAGES; page += 1) {
          const result = await listEvents(
            { q: query || undefined, cursor },
            controller.signal,
          )
          collected.push(
            ...result.items.filter((e) => wanted.includes(e.review_status)),
          )
          if (!result.next_cursor || collected.length >= HISTORY_PAGE_TARGET) {
            break
          }
          cursor = result.next_cursor
        }
        if (!cancelled) setEvents(collected)
        return
      }
      const reviewStatus = filter === 'pending' ? 'pending' : undefined
      const result = await listEvents(
        { reviewStatus, q: query || undefined },
        controller.signal,
      )
      if (!cancelled) setEvents(result.items)
    }

    run()
      .catch((error: unknown) => {
        if (
          cancelled ||
          (error instanceof DOMException && error.name === 'AbortError')
        )
          return
        if (error instanceof ApiError && error.status === 401) {
          onSessionExpired()
          return
        }
        setQueueError(describeApiError(error))
      })
      .finally(() => {
        if (!cancelled) setQueueLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [filter, query, historyStatus, onSessionExpired])

  // EVT-GET. `detailRefreshToken` permite reintentar sin cambiar de caso
  // (p. ej. cuando la evidencia está "processing"/"unavailable" y se quiere
  // volver a comprobar el estado del evento).
  useEffect(() => {
    let cancelled = false
    if (!eventId) {
      void Promise.resolve().then(() => {
        if (cancelled) return
        setDetail(null)
        setActivity([])
      })
      return () => {
        cancelled = true
      }
    }
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (cancelled) return
      setDetailLoading(true)
      setDetailError(undefined)
      setDecideError(undefined)
    })
    getEvent(eventId, controller.signal)
      .then(({ event, activity }) => {
        if (cancelled) return
        setDetail(event)
        setActivity(activity)
      })
      .catch((error: unknown) => {
        if (
          cancelled ||
          (error instanceof DOMException && error.name === 'AbortError')
        )
          return
        if (error instanceof ApiError && error.status === 401) {
          onSessionExpired()
          return
        }
        setDetailError(describeApiError(error))
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false)
      })
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [eventId, onSessionExpired, detailRefreshToken])

  // EVT-EVIDENCE. Solo se llama cuando el evento reporta evidencia
  // "available"; "processing"/"unavailable" se reintentan recargando el
  // evento (detailRefreshToken), no este efecto.
  useEffect(() => {
    let cancelled = false
    if (
      !eventId ||
      !detail?.evidence ||
      detail.evidence.status !== 'available'
    ) {
      void Promise.resolve().then(() => {
        if (!cancelled) setEvidence(null)
      })
      return () => {
        cancelled = true
      }
    }
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (!cancelled) setEvidenceError(undefined)
    })
    getEvidenceAccess(eventId, detail.evidence.id, controller.signal)
      .then((access) => {
        if (!cancelled) setEvidence(access)
      })
      .catch((error: unknown) => {
        if (
          cancelled ||
          (error instanceof DOMException && error.name === 'AbortError')
        )
          return
        if (error instanceof ApiError && error.status === 401) {
          onSessionExpired()
          return
        }
        setEvidenceError(describeApiError(error))
      })
    return () => {
      cancelled = true
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    eventId,
    detail?.evidence?.id,
    detail?.evidence?.status,
    evidenceRequestToken,
    onSessionExpired,
  ])

  async function handleDecide(
    outcome: 'confirmed' | 'dismissed',
    extra?: { reason?: string; observation?: string },
  ) {
    if (!eventId || !detail) return
    setDeciding(true)
    setDecideError(undefined)
    try {
      const result = await decide(eventId, {
        outcome,
        expectedVersion: detail.version,
        reason: extra?.reason,
        observation: extra?.observation,
      })
      setDetail({
        ...detail,
        review_status: result.review_status,
        version: result.version,
        decision: result.decision,
      })
      // El filtro "Pendientes" ya no debe mostrar este caso una vez decidido
      // (EVT-LIST lo había traído filtrado por review_status=pending).
      setEvents((current) =>
        filter === 'pending'
          ? current.filter((e) => e.id !== eventId)
          : current.map((e) =>
              e.id === eventId
                ? {
                    ...e,
                    review_status: result.review_status,
                    version: result.version,
                  }
                : e,
            ),
      )
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onSessionExpired()
        return
      }
      if (
        error instanceof ApiError &&
        (error.code === 'VERSION_CONFLICT' ||
          error.code === 'EVENT_ALREADY_DECIDED')
      ) {
        try {
          const fresh = await getEvent(eventId)
          setDetail(fresh.event)
          setActivity(fresh.activity)
          setDecideError(
            'El caso fue actualizado por otra autoridad. Se actualizó con el estado vigente.',
          )
        } catch {
          setDecideError(
            'El caso fue actualizado por otra autoridad, pero no se pudo recargar su estado vigente. Actualiza la página.',
          )
        }
      } else if (
        error instanceof ApiError &&
        error.code === 'REASON_REQUIRED'
      ) {
        setDecideError('Selecciona un motivo de descarte.')
      } else {
        setDecideError(describeApiError(error))
      }
    } finally {
      setDeciding(false)
    }
  }

  const showQueueOnMobile = !eventId
  const heading = filter === 'history' ? 'Historial' : 'Centro de vigilancia'
  const basePath = filter === 'history' ? '/historial' : '/centro'

  // Las pestañas Todas/Pendientes/Historial solo cambiaban el estado local:
  // la URL se quedaba en /centro o /historial mientras basePath/heading
  // seguían el filtro, desincronizando los enlaces de la bandeja de la ruta
  // visible. Navegar a la lista del nuevo basePath mantiene ambos juntos.
  function handleFilterChange(next: QueueFilter) {
    const nextBasePath = next === 'history' ? '/historial' : '/centro'
    setFilter(next)
    if (nextBasePath !== basePath) {
      void navigate(nextBasePath)
    }
  }

  return (
    <main className="flex flex-1 flex-col gap-4 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-neutral-900 sm:text-[28px]">
          {heading}
        </h1>
        {filter === 'history' ? (
          <button
            type="button"
            onClick={() => setHistoryStatusDialogOpen(true)}
            className="h-11 shrink-0 rounded-xl border border-neutral-200 bg-white px-5 text-sm font-semibold text-brand-700"
          >
            Filtrar historial
          </button>
        ) : null}
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <QueuePanel
          className={showQueueOnMobile ? 'flex' : 'hidden lg:flex'}
          events={events}
          selectedEventId={eventId}
          filter={filter}
          onFilterChange={handleFilterChange}
          onSearch={setQuery}
          loading={queueLoading}
          error={queueError}
          basePath={basePath}
        />
        {eventId ? (
          detailLoading ? (
            <p role="status" className="flex-1 text-sm text-neutral-500">
              Cargando incidencia…
            </p>
          ) : detailError ? (
            <p role="alert" className="flex-1 text-sm text-danger-600">
              {detailError}
            </p>
          ) : detail ? (
            <>
              <EvidencePanel
                event={detail}
                evidence={evidence}
                evidenceError={evidenceError}
                onRetryEvidence={() => setEvidenceRequestToken((t) => t + 1)}
                onRetryEvent={() => setDetailRefreshToken((t) => t + 1)}
                onDecide={handleDecide}
                deciding={deciding}
                decideError={decideError}
                online={online}
                backHref={basePath}
              />
              <ContextPanel
                event={detail}
                activity={activity}
                className="hidden lg:flex"
              />
            </>
          ) : null
        ) : (
          <p className="hidden flex-1 items-center justify-center rounded-xl border border-dashed border-neutral-200 p-10 text-center text-sm text-neutral-500 lg:flex">
            Selecciona una incidencia de la bandeja para revisar su evidencia y
            contexto.
          </p>
        )}
      </div>

      {historyStatusDialogOpen ? (
        <Dialog
          title="Filtrar historial"
          onClose={() => setHistoryStatusDialogOpen(false)}
        >
          <p className="text-sm text-neutral-900">
            Filtra sin perder la evidencia.
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              setHistoryStatus('all')
              setHistoryStatusDialogOpen(false)
            }}
          >
            Todas
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setHistoryStatus('confirmed')
              setHistoryStatusDialogOpen(false)
            }}
          >
            Confirmadas
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setHistoryStatus('dismissed')
              setHistoryStatusDialogOpen(false)
            }}
          >
            Descartadas
          </Button>
          <Button
            variant="secondary"
            onClick={() => setHistoryStatusDialogOpen(false)}
          >
            Cerrar
          </Button>
        </Dialog>
      ) : null}
    </main>
  )
}
