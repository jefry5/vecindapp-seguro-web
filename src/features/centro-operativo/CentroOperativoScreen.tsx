import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useOperatorSession } from '@/shared/context/OperatorSessionContext'
import { ApiError, describeApiError } from '@/shared/api/httpClient'
import { Dialog } from '@/shared/components/Dialog'
import { Button } from '@/shared/components/Button'
import { ContextPanel } from './components/ContextPanel'
import { EvidencePanel } from './components/EvidencePanel'
import { QueuePanel } from './components/QueuePanel'
import {
  decide,
  getEvent,
  getEvidenceAccess,
  listEvents,
  type ListEventsFilter,
} from './api'
import {
  forgetIntents,
  intentFor,
  isDecisionOfIntent,
  type DecisionIntent,
  type DecisionIntents,
} from './decisionIntents'
import type { DiscardReason } from './eventCatalog'
import type {
  ActivityEntry,
  DecisionTarget,
  EventDetail,
  EventSummary,
  EvidenceAccess,
} from './types'

type QueueFilter = 'all' | 'pending' | 'history'
type HistoryStatus = 'all' | 'confirmed' | 'dismissed'

// Consulta EVT-LIST de cada vista. `review_status` admite un solo valor y no hay
// un filtro "no pendiente": el historial sin estado pide todo y oculta en React
// las pendientes, así que solo ve lo decidido de las páginas ya consultadas.
function listRequest(
  filter: QueueFilter,
  historyStatus: HistoryStatus,
  query: string,
): ListEventsFilter {
  const reviewStatus =
    filter === 'pending'
      ? 'pending'
      : filter === 'history' && historyStatus !== 'all'
        ? historyStatus
        : undefined
  return { reviewStatus, q: query || undefined }
}

// Una incidencia modificada entre páginas puede volver a llegar: conserva su
// posición y se queda con la versión más reciente.
function mergeEventPage(
  current: EventSummary[],
  page: EventSummary[],
): EventSummary[] {
  const merged = new Map(current.map((event) => [event.id, event]))
  for (const event of page) {
    const known = merged.get(event.id)
    if (!known || event.version >= known.version) merged.set(event.id, event)
  }
  return [...merged.values()]
}

// La actualización reemplaza las páginas cargadas por la primera, salvo que una
// decisión de esta pantalla ya haya dejado una versión más reciente de la fila.
function replaceWithFirstPage(
  current: EventSummary[],
  page: EventSummary[],
): EventSummary[] {
  const known = new Map(current.map((event) => [event.id, event]))
  return mergeEventPage(
    [],
    page.map((event) => {
      const previous = known.get(event.id)
      return previous && previous.version > event.version ? previous : event
    }),
  )
}

const STATE_CHANGED_MESSAGE =
  'No se pudo completar la operación porque el estado de la incidencia cambió. Se actualizó la información; revísala antes de continuar.'

// Sin respuesta, un 5xx o una respuesta inutilizable no prueban que la decisión
// no se haya guardado; un 4xx sí es una respuesta definitiva del backend.
function isUncertainFailure(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= 500
}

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
  const { account, online, onSessionExpired } = useOperatorSession()
  const accountId = account?.id

  const [events, setEvents] = useState<EventSummary[]>([])
  const [queueLoading, setQueueLoading] = useState(true)
  const [queueError, setQueueError] = useState<string>()
  const [filter, setFilter] = useState<QueueFilter>(defaultFilter)
  const [query, setQuery] = useState('')
  const [historyStatus, setHistoryStatus] = useState<HistoryStatus>('all')
  const [historyStatusDialogOpen, setHistoryStatusDialogOpen] = useState(false)
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadMoreError, setLoadMoreError] = useState<string>()
  const [refreshing, setRefreshing] = useState(false)
  const [refreshResult, setRefreshResult] = useState<{ error?: string }>()

  // Otra consulta: nada de la anterior (filas, cursor ni errores) sigue en
  // pantalla mientras llega la nueva. Misma técnica que al cambiar de incidencia.
  const listKey = `${filter}|${historyStatus}|${query}`
  const [stateListKey, setStateListKey] = useState(listKey)
  if (stateListKey !== listKey) {
    setStateListKey(listKey)
    setEvents([])
    setNextCursor(null)
    setLoadingMore(false)
    setLoadMoreError(undefined)
    setRefreshing(false)
    setRefreshResult(undefined)
    setQueueLoading(true)
    setQueueError(undefined)
  }

  const [detail, setDetail] = useState<EventDetail | null>(null)
  const [activity, setActivity] = useState<ActivityEntry[]>([])
  const [detailLoading, setDetailLoading] = useState(Boolean(eventId))
  const [detailError, setDetailError] = useState<string>()
  const [detailRefreshToken, setDetailRefreshToken] = useState(0)

  const [evidence, setEvidence] = useState<EvidenceAccess | null>(null)
  const [evidenceError, setEvidenceError] = useState<string>()
  const [evidenceRequestToken, setEvidenceRequestToken] = useState(0)

  const [deciding, setDeciding] = useState(false)
  const [decideError, setDecideError] = useState<string>()
  // Resultado de una decisión cuya incidencia ya no está en pantalla: se
  // informa fuera de los paneles y nombrando el caso, nunca como de otro.
  const [decisionNotice, setDecisionNotice] = useState<{
    message: string
    failed: boolean
  }>()
  // Decisiones cuyo resultado se desconoce: como mucho una por incidencia, que
  // no admite otra decisión hasta comprobar su estado.
  const [uncertainIntents, setUncertainIntents] = useState<DecisionIntent[]>([])

  // Incidencia cambiada: se invalida todo lo suyo durante el render (patrón
  // de React para ajustar estado al cambiar una prop), así ningún fotograma
  // ni efecto llega a ver el detalle o la evidencia de la anterior.
  const [stateEventId, setStateEventId] = useState(eventId)
  if (stateEventId !== eventId) {
    setStateEventId(eventId)
    setDetail(null)
    setActivity([])
    setDetailLoading(Boolean(eventId))
    setDetailError(undefined)
    setEvidence(null)
    setEvidenceError(undefined)
    setDecideError(undefined)
    setDecisionNotice(undefined)
  }

  // El detalle y la evidencia solo cuentan si son de la incidencia de la URL.
  const selectedDetail = detail?.id === eventId ? detail : null
  const evidenceIdToLoad =
    selectedDetail?.evidence?.status === 'available'
      ? selectedDetail.evidence.id
      : null
  const selectedEvidence =
    evidence?.evidence_id === evidenceIdToLoad ? evidence : null

  // Para que una respuesta asíncrona compare con la selección vigente, no
  // con la del render en que empezó.
  const selectedEventIdRef = useRef(eventId)
  useLayoutEffect(() => {
    selectedEventIdRef.current = eventId
  }, [eventId])

  // Decisión en curso (una a la vez). El ref bloquea varios envíos en el
  // mismo instante, antes de que `deciding` deshabilite los botones.
  // `reloaded`: se volvió a pedir el detalle de esa incidencia mientras tanto,
  // así que esa lectura puede ser anterior a la decisión.
  const decisionInFlightRef = useRef<{
    eventId: string
    reloaded: boolean
  } | null>(null)

  const intentsRef = useRef<DecisionIntents>(new Map())
  const uncertainIntentsRef = useRef(uncertainIntents)
  useLayoutEffect(() => {
    uncertainIntentsRef.current = uncertainIntents
  }, [uncertainIntents])

  const clearUncertainIntent = useCallback((targetEventId: string) => {
    setUncertainIntents((current) =>
      current.filter((intent) => intent.eventId !== targetEventId),
    )
  }, [])

  // El mensaje solo reconoce la decisión como propia con la auditoría de FastAPI.
  const noticeForDecidedEvent = useCallback(
    (event: EventDetail, intent: DecisionIntent) => {
      setDecisionNotice({
        message: isDecisionOfIntent(event, intent, accountId)
          ? `La decisión sobre ${event.id} quedó registrada con tu cuenta.`
          : `La incidencia ${event.id} ya tiene una decisión registrada. Revisa su estado actualizado.`,
        failed: false,
      })
    },
    [accountId],
  )

  // Si el servidor ya no muestra la incidencia tal como la vio la intención,
  // esta queda resuelta y nunca se reenvía: el backend solo la aplicaría sobre
  // esa versión pendiente, así que ya no puede registrarse más tarde. Un
  // `pending` con la misma versión, en cambio, no prueba nada.
  const settleUncertainIntent = useCallback(
    (event: EventDetail, intent: DecisionIntent) => {
      if (
        event.review_status === 'pending' &&
        event.version === intent.expectedVersion
      ) {
        return false
      }
      forgetIntents(intentsRef.current, event.id)
      clearUncertainIntent(event.id)
      if (event.review_status === 'pending') {
        setDecideError(STATE_CHANGED_MESSAGE)
      } else {
        noticeForDecidedEvent(event, intent)
      }
      return true
    },
    [clearUncertainIntent, noticeForDecidedEvent],
  )

  const listGenerationRef = useRef(0)
  const loadMoreControllerRef = useRef<AbortController | null>(null)
  const refreshControllerRef = useRef<AbortController | null>(null)
  // `onSessionExpired` cambia con cada navegación (useNavigate). Como
  // dependencia del listado, abrir una fila descartaría las páginas cargadas.
  const onSessionExpiredRef = useRef(onSessionExpired)
  useLayoutEffect(() => {
    onSessionExpiredRef.current = onSessionExpired
  }, [onSessionExpired])

  // EVT-LIST. El reset de loading/error se difiere a un microtask: llamar
  // setState de forma síncrona en el cuerpo del efecto dispara un render en
  // cascada durante el commit (react-hooks/set-state-in-effect).
  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    // Una página o actualización de la consulta anterior deja de contar aquí.
    listGenerationRef.current += 1
    loadMoreControllerRef.current?.abort()
    loadMoreControllerRef.current = null
    refreshControllerRef.current?.abort()
    refreshControllerRef.current = null
    void Promise.resolve().then(() => {
      if (cancelled) return
      setQueueLoading(true)
      setQueueError(undefined)
    })

    listEvents(listRequest(filter, historyStatus, query), controller.signal)
      .then((result) => {
        if (cancelled) return
        setEvents(mergeEventPage([], result.items))
        setNextCursor(result.next_cursor)
      })
      .catch((error: unknown) => {
        if (
          cancelled ||
          (error instanceof DOMException && error.name === 'AbortError')
        )
          return
        if (error instanceof ApiError && error.status === 401) {
          onSessionExpiredRef.current()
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
      loadMoreControllerRef.current?.abort()
      loadMoreControllerRef.current = null
      refreshControllerRef.current?.abort()
      refreshControllerRef.current = null
    }
  }, [filter, query, historyStatus])

  // Pide la página siguiente a petición del operador. El ref bloquea varios
  // clics en el mismo instante; con error no cambia el cursor, así que
  // reintentar repite la misma página sin perder lo ya cargado.
  async function handleLoadMore() {
    if (
      !nextCursor ||
      loadMoreControllerRef.current ||
      refreshControllerRef.current
    ) {
      return
    }
    const generation = listGenerationRef.current
    const controller = new AbortController()
    loadMoreControllerRef.current = controller
    setLoadingMore(true)
    setLoadMoreError(undefined)
    setRefreshResult(undefined)
    try {
      const result = await listEvents(
        { ...listRequest(filter, historyStatus, query), cursor: nextCursor },
        controller.signal,
      )
      if (generation !== listGenerationRef.current) return
      setEvents((current) => mergeEventPage(current, result.items))
      setNextCursor(result.next_cursor)
    } catch (error) {
      if (
        generation !== listGenerationRef.current ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        return
      }
      if (error instanceof ApiError && error.status === 401) {
        onSessionExpired()
        return
      }
      setLoadMoreError(describeApiError(error))
    } finally {
      if (loadMoreControllerRef.current === controller) {
        loadMoreControllerRef.current = null
        setLoadingMore(false)
      }
    }
  }

  // EVT-GET. `detailRefreshToken` permite reintentar sin cambiar de caso
  // (p. ej. cuando la evidencia está "processing"/"unavailable" y se quiere
  // volver a comprobar el estado del evento).
  useEffect(() => {
    if (!eventId) return
    let cancelled = false
    const inFlight = decisionInFlightRef.current
    if (inFlight?.eventId === eventId) inFlight.reloaded = true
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
        if (event.id !== eventId) {
          setDetailError('La respuesta no corresponde a esta incidencia.')
          return
        }
        setDetail(event)
        setActivity(activity)
        const uncertain = uncertainIntentsRef.current.find(
          (intent) => intent.eventId === event.id,
        )
        if (uncertain) settleUncertainIntent(event, uncertain)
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
  }, [eventId, onSessionExpired, detailRefreshToken, settleUncertainIntent])

  // EVT-EVIDENCE. Solo se llama cuando el evento reporta evidencia
  // "available"; "processing"/"unavailable" se reintentan recargando el
  // evento (detailRefreshToken), no este efecto.
  useEffect(() => {
    let cancelled = false
    if (!eventId || !evidenceIdToLoad) {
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
    getEvidenceAccess(eventId, evidenceIdToLoad, controller.signal)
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
  }, [eventId, evidenceIdToLoad, evidenceRequestToken, onSessionExpired])

  // Envía una intención y clasifica su resultado. Quien llama tiene tomado el
  // bloqueo de decisión en curso.
  async function submitIntent(
    intent: DecisionIntent,
    inFlight: { eventId: string; reloaded: boolean },
    isRetry: boolean,
  ) {
    const decidedEventId = intent.eventId
    const isStillSelected = () => selectedEventIdRef.current === decidedEventId
    try {
      const result = await decide(intent)
      forgetIntents(intentsRef.current, decidedEventId)
      clearUncertainIntent(decidedEventId)
      setEvents((current) =>
        current.map((e) =>
          e.id === decidedEventId
            ? {
                ...e,
                review_status: result.review_status,
                version: result.version,
              }
            : e,
        ),
      )
      if (!isStillSelected()) {
        setDecisionNotice({
          message: `La decisión sobre ${decidedEventId} quedó registrada.`,
          failed: false,
        })
      } else if (inFlight.reloaded || isRetry) {
        // Un reintento puede devolver la respuesta guardada del primer envío:
        // el estado vigente solo lo da una lectura nueva.
        setDetailRefreshToken((t) => t + 1)
      } else {
        setDetail((current) =>
          current?.id === decidedEventId
            ? {
                ...current,
                review_status: result.review_status,
                version: result.version,
                decision: result.decision,
              }
            : current,
        )
      }
    } catch (error) {
      if (isUncertainFailure(error)) {
        setUncertainIntents((current) => [
          ...current.filter((i) => i.eventId !== decidedEventId),
          intent,
        ])
        return
      }
      forgetIntents(intentsRef.current, decidedEventId)
      clearUncertainIntent(decidedEventId)
      if (error instanceof ApiError && error.status === 401) {
        onSessionExpired()
        return
      }
      if (!isStillSelected() || inFlight.reloaded) {
        setDecisionNotice({
          message: `No se pudo confirmar la decisión sobre ${decidedEventId}: ${describeApiError(error)} Ábrela para revisar su estado.`,
          failed: true,
        })
        if (isStillSelected()) setDetailRefreshToken((t) => t + 1)
      } else if (error instanceof ApiError && error.status === 409) {
        // Un 409 no dice quién cambió la incidencia, y dos envíos simultáneos
        // de la misma clave también acaban en EVENT_ALREADY_DECIDED: lo decide
        // el estado vigente.
        try {
          const fresh = await getEvent(decidedEventId)
          if (!isStillSelected()) return
          setDetail(fresh.event)
          setActivity(fresh.activity)
          if (fresh.event.review_status !== 'pending') {
            noticeForDecidedEvent(fresh.event, intent)
          } else if (error.code === 'IDEMPOTENCY_CONFLICT') {
            setDecideError(
              'No se pudo completar la operación por un conflicto con otra solicitud. Se actualizó la información; revísala antes de continuar.',
            )
          } else {
            setDecideError(STATE_CHANGED_MESSAGE)
          }
        } catch {
          if (!isStillSelected()) return
          setDecideError(
            'No se pudo completar la operación porque el estado de la incidencia cambió, y no se pudo recargar. Actualiza la página antes de continuar.',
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
    }
  }

  async function handleDecide(
    outcome: 'confirmed' | 'dismissed',
    target: DecisionTarget,
    extra?: { reason?: DiscardReason; observation?: string },
  ) {
    if (!eventId || !selectedDetail || decisionInFlightRef.current) return
    // Última comprobación antes de enviar: lo que vio el operador debe seguir
    // siendo la incidencia seleccionada, pendiente y en esa misma versión.
    if (
      target.eventId !== selectedEventIdRef.current ||
      target.eventId !== selectedDetail.id ||
      target.version !== selectedDetail.version ||
      selectedDetail.review_status !== 'pending' ||
      uncertainIntents.some((intent) => intent.eventId === target.eventId)
    ) {
      setDecideError('La incidencia cambió. Revísala antes de decidir.')
      return
    }
    const intent = intentFor(intentsRef.current, {
      eventId: target.eventId,
      expectedVersion: target.version,
      outcome,
      reason: extra?.reason ?? null,
      observation: extra?.observation ?? null,
    })
    // La operación pertenece a esta incidencia aunque la selección cambie. El
    // POST no se aborta: una vez enviado, abortarlo no revierte la decisión.
    const inFlight = { eventId: intent.eventId, reloaded: false }
    decisionInFlightRef.current = inFlight
    setDeciding(true)
    setDecideError(undefined)
    setDecisionNotice(undefined)
    try {
      await submitIntent(intent, inFlight, false)
    } finally {
      decisionInFlightRef.current = null
      setDeciding(false)
    }
  }

  // Vuelve a pedir la primera página a petición del operador. Solo toca la lista:
  // el detalle, la evidencia y las intenciones de decisión no dependen de ella, y
  // un `pending` en el listado no resuelve una decisión incierta. Si falla, la
  // lista y su cursor siguen siendo los de antes.
  async function handleRefresh() {
    if (
      queueLoading ||
      refreshControllerRef.current ||
      loadMoreControllerRef.current ||
      decisionInFlightRef.current
    ) {
      return
    }
    const generation = listGenerationRef.current
    const controller = new AbortController()
    refreshControllerRef.current = controller
    setRefreshing(true)
    setRefreshResult(undefined)
    try {
      const result = await listEvents(
        listRequest(filter, historyStatus, query),
        controller.signal,
      )
      if (generation !== listGenerationRef.current) return
      setEvents((current) => replaceWithFirstPage(current, result.items))
      setNextCursor(result.next_cursor)
      setLoadMoreError(undefined)
      setQueueError(undefined)
      setRefreshResult({})
    } catch (error) {
      if (
        generation !== listGenerationRef.current ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        return
      }
      if (error instanceof ApiError && error.status === 401) {
        onSessionExpired()
        return
      }
      setRefreshResult({ error: describeApiError(error) })
    } finally {
      if (refreshControllerRef.current === controller) {
        refreshControllerRef.current = null
        setRefreshing(false)
      }
    }
  }

  // Resuelve una decisión de resultado desconocido, siempre a petición del
  // operador. Primero consulta el estado. Si sigue pendiente y en la misma
  // versión, "retry" reenvía la misma intención (misma clave y mismo cuerpo) y
  // "check" no hace nada más: el POST perdido aún podría llegar al backend, así
  // que no hay forma segura de liberar la incidencia para otra decisión.
  async function handleResolveUncertain(mode: 'retry' | 'check') {
    const intent = uncertainIntents.find((i) => i.eventId === eventId)
    if (!intent || decisionInFlightRef.current) return
    const inFlight = { eventId: intent.eventId, reloaded: false }
    decisionInFlightRef.current = inFlight
    const isStillSelected = () => selectedEventIdRef.current === intent.eventId
    setDeciding(true)
    setDecideError(undefined)
    setDecisionNotice(undefined)
    try {
      let fresh
      try {
        fresh = await getEvent(intent.eventId)
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          onSessionExpired()
        } else if (isStillSelected()) {
          setDecideError(
            `No se pudo comprobar el estado de la incidencia: ${describeApiError(error)} No se reenvió la decisión.`,
          )
        }
        return
      }
      // Cambió la selección durante la consulta: se conserva la intención y no
      // se envía nada sin que el operador lo vea.
      if (!isStillSelected()) return
      setDetail(fresh.event)
      setActivity(fresh.activity)
      if (settleUncertainIntent(fresh.event, intent)) return
      if (mode === 'check') {
        setDecideError(
          'La incidencia sigue pendiente en el servidor, pero eso no confirma que la decisión anterior no vaya a registrarse. Puedes reintentar la misma operación.',
        )
        return
      }
      await submitIntent(intent, inFlight, true)
    } finally {
      decisionInFlightRef.current = null
      setDeciding(false)
    }
  }

  // Una decisión puede terminar con otra pestaña activa: el filtro se aplica
  // al mostrar, para no depender del que había cuando se envió.
  const visibleEvents =
    filter === 'pending'
      ? events.filter((e) => e.review_status === 'pending')
      : filter === 'history'
        ? events.filter((e) => e.review_status !== 'pending')
        : events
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
      {decisionNotice ? (
        <p
          role={decisionNotice.failed ? 'alert' : 'status'}
          className={`text-[13px] ${decisionNotice.failed ? 'text-danger-600' : 'text-neutral-700'}`}
        >
          {decisionNotice.message}
        </p>
      ) : null}
      {uncertainIntents
        .filter((intent) => intent.eventId !== eventId)
        .map((intent) => (
          <p
            key={intent.eventId}
            role="alert"
            className="text-[13px] text-danger-600"
          >
            No se pudo determinar si la decisión sobre {intent.eventId} quedó
            registrada.{' '}
            <Link
              to={`${basePath}/incidencias/${encodeURIComponent(intent.eventId)}`}
              className="font-semibold underline"
            >
              Ábrela para comprobarlo
            </Link>
          </p>
        ))}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <QueuePanel
          className={showQueueOnMobile ? 'flex' : 'hidden lg:flex'}
          events={visibleEvents}
          selectedEventId={eventId}
          filter={filter}
          onFilterChange={handleFilterChange}
          onSearch={setQuery}
          loading={queueLoading}
          error={queueError}
          hasMore={nextCursor !== null}
          loadingMore={loadingMore}
          loadMoreError={loadMoreError}
          onLoadMore={() => void handleLoadMore()}
          refreshing={refreshing}
          refreshResult={refreshResult}
          refreshBlocked={deciding}
          onRefresh={() => void handleRefresh()}
          decidedOnly={filter === 'history' && historyStatus === 'all'}
          basePath={basePath}
        />
        {eventId ? (
          detailLoading || (!detailError && !selectedDetail) ? (
            <p role="status" className="flex-1 text-sm text-neutral-500">
              Cargando incidencia…
            </p>
          ) : detailError ? (
            <p role="alert" className="flex-1 text-sm text-danger-600">
              {detailError}
            </p>
          ) : selectedDetail ? (
            <>
              <EvidencePanel
                key={selectedDetail.id}
                event={selectedDetail}
                evidence={selectedEvidence}
                evidenceError={evidenceError}
                onRetryEvidence={() => setEvidenceRequestToken((t) => t + 1)}
                onRetryEvent={() => setDetailRefreshToken((t) => t + 1)}
                onDecide={handleDecide}
                deciding={deciding}
                decideError={decideError}
                uncertainIntent={uncertainIntents.find(
                  (intent) => intent.eventId === selectedDetail.id,
                )}
                onRetryUncertain={() => void handleResolveUncertain('retry')}
                onCheckUncertain={() => void handleResolveUncertain('check')}
                online={online}
                backHref={basePath}
              />
              <ContextPanel
                key={`${selectedDetail.id}-context`}
                event={selectedDetail}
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
