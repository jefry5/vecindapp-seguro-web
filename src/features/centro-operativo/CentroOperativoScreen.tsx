import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { getCurrentAccount, logout } from '@/shared/api/session'
import { ApiError, NetworkError } from '@/shared/api/httpClient'
import type { Account } from '@/shared/api/types'
import { useOnlineStatus } from '@/shared/hooks/useOnlineStatus'
import { AppHeader } from './components/AppHeader'
import { ContextPanel } from './components/ContextPanel'
import { EvidencePanel } from './components/EvidencePanel'
import { QueuePanel } from './components/QueuePanel'
import { decide, getEvent, getEvidenceAccess, listEvents } from './api'
import type {
  ActivityEntry,
  EventDetail,
  EventSummary,
  EvidenceAccess,
} from './types'

type QueueFilter = 'all' | 'pending' | 'history'

// EVT-LIST no ofrece un filtro "no pendiente": para Historial se pagina
// localmente hasta juntar un lote razonable o agotar el cursor.
const HISTORY_PAGE_TARGET = 20
const HISTORY_MAX_PAGES = 5

// Figma: 02 · INCIDENCIAS — Cola y revisión (639:2926 desktop, 639:2932
// tablet, 639:2938 móvil). Layout de 3 columnas desde `lg` (1024px, igual
// en tablet y desktop); en móvil es maestro-detalle (cola o detalle, nunca
// ambos a la vez, según docs/producto.md).
export function CentroOperativoScreen() {
  const { eventId } = useParams<{ eventId?: string }>()
  const navigate = useNavigate()
  const online = useOnlineStatus()

  const [account, setAccount] = useState<Account | null>(null)
  const [sessionError, setSessionError] = useState<string>()

  const [events, setEvents] = useState<EventSummary[]>([])
  const [queueLoading, setQueueLoading] = useState(true)
  const [queueError, setQueueError] = useState<string>()
  const [filter, setFilter] = useState<QueueFilter>('all')
  const [query, setQuery] = useState('')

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

  const handleSessionExpired = useCallback(() => {
    void navigate('/iniciar-sesion', { replace: true })
  }, [navigate])

  // AUTH-ME: identifica a la autoridad y detecta sesión expirada al entrar
  // directo a esta ruta (sin pasar por LoginRoute).
  useEffect(() => {
    const controller = new AbortController()
    getCurrentAccount(controller.signal)
      .then(({ account }) => setAccount(account))
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) {
          handleSessionExpired()
          return
        }
        if (error instanceof NetworkError) {
          setSessionError('No se pudo conectar con el servidor.')
          return
        }
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setSessionError('No se pudo confirmar la sesión.')
        }
      })
    return () => controller.abort()
  }, [handleSessionExpired])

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
        const collected: EventSummary[] = []
        let cursor: string | undefined
        for (let page = 0; page < HISTORY_MAX_PAGES; page += 1) {
          const result = await listEvents(
            { q: query || undefined, cursor },
            controller.signal,
          )
          collected.push(
            ...result.items.filter((e) => e.review_status !== 'pending'),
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
          handleSessionExpired()
          return
        }
        setQueueError(describeLoadError(error))
      })
      .finally(() => {
        if (!cancelled) setQueueLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [filter, query, handleSessionExpired])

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
          handleSessionExpired()
          return
        }
        setDetailError(describeLoadError(error))
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false)
      })
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [eventId, handleSessionExpired, detailRefreshToken])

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
          handleSessionExpired()
          return
        }
        setEvidenceError(describeLoadError(error))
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
    handleSessionExpired,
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
      setEvents((current) =>
        current.map((e) =>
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
        handleSessionExpired()
        return
      }
      if (
        error instanceof ApiError &&
        (error.code === 'VERSION_CONFLICT' ||
          error.code === 'EVENT_ALREADY_DECIDED')
      ) {
        setDecideError(
          'El caso fue actualizado por otra autoridad. Se actualizó con el estado vigente.',
        )
        try {
          const fresh = await getEvent(eventId)
          setDetail(fresh.event)
          setActivity(fresh.activity)
        } catch {
          // El estado vigente queda pendiente; el error ya es visible.
        }
      } else if (
        error instanceof ApiError &&
        error.code === 'REASON_REQUIRED'
      ) {
        setDecideError('Selecciona un motivo de descarte.')
      } else {
        setDecideError(describeLoadError(error))
      }
    } finally {
      setDeciding(false)
    }
  }

  async function handleLogout() {
    try {
      await logout()
    } finally {
      void navigate('/iniciar-sesion', { replace: true })
    }
  }

  const showQueueOnMobile = !eventId

  return (
    <div className="flex min-h-svh flex-col bg-neutral-50">
      <AppHeader account={account} onLogout={() => void handleLogout()} />
      <main className="flex flex-1 flex-col gap-4 p-4 sm:p-6">
        <h1 className="text-2xl font-semibold text-neutral-900 sm:text-[28px]">
          Centro de vigilancia
        </h1>
        {sessionError ? (
          <p role="alert" className="text-[13px] text-danger-600">
            {sessionError}
          </p>
        ) : null}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <QueuePanel
            className={showQueueOnMobile ? 'flex' : 'hidden lg:flex'}
            events={events}
            selectedEventId={eventId}
            filter={filter}
            onFilterChange={setFilter}
            onSearch={setQuery}
            loading={queueLoading}
            error={queueError}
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
              Selecciona una incidencia de la bandeja para revisar su evidencia
              y contexto.
            </p>
          )}
        </div>
      </main>
    </div>
  )
}

function describeLoadError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403)
      return 'No tienes permiso para consultar este recurso.'
    if (error.status === 404) return 'El recurso no está disponible.'
    if (error.status === 409) return 'El recurso tiene un conflicto de versión.'
    if (error.status === 503)
      return 'El servicio no está disponible en este momento.'
    return error.message
  }
  if (error instanceof NetworkError)
    return 'No se pudo conectar con el servidor.'
  return 'Ocurrió un error inesperado.'
}
