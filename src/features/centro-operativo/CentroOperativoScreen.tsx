import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useOperatorSession } from '@/shared/context/OperatorSessionContext'
import {
  ApiError,
  describeApiError,
  getSessionRevision,
} from '@/shared/api/httpClient'
import {
  canCorrect,
  createCorrectionIntent,
  type CorrectionIntent,
} from './correctionIntents'
import { ContextPanel } from './components/ContextPanel'
import { EvidencePanel } from './components/EvidencePanel'
import { StatusFilterDropdown } from './components/StatusFilterDropdown'
import {
  correctDecision,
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
import type { DiscardReason, StatusFilter } from './eventCatalog'
import type {
  ActivityEntry,
  DecisionTarget,
  EventDetail,
  EventPage,
  EventSummary,
  EvidenceAccess,
} from './types'

function listRequest(filter: StatusFilter): ListEventsFilter {
  return { reviewStatus: filter === 'all' ? undefined : filter }
}

// Más reciente primero: así "la última alerta registrada" es siempre la
// primera que se ve, sin depender del orden de severidad que usa el servidor.
function byRecency(events: EventSummary[]): EventSummary[] {
  return [...events].sort(
    (a, b) =>
      new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime(),
  )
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

const STATE_CHANGED_MESSAGE =
  'No se pudo completar la operación porque el estado de la incidencia cambió. Se actualizó la información; revísala antes de continuar.'

// Sin respuesta, un 5xx o una respuesta inutilizable no prueban que la decisión
// no se haya guardado; un 4xx sí es una respuesta definitiva del backend.
function isUncertainFailure(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= 500
}

// Centro de vigilancia: siempre video + ubicación de una incidencia, nunca
// una bandeja (esa vive solo en Historial — HistorialScreen.tsx — que entra
// aquí mismo al elegir una fila). El filtro decide qué conjunto recorren las
// flechas de "Alerta anterior/siguiente".
export function CentroOperativoScreen() {
  const navigate = useNavigate()
  const { eventId } = useParams<{ eventId?: string }>()
  const { account, online, onSessionExpired } = useOperatorSession()
  const accountId = account?.id

  const [queueRefreshToken, setQueueRefreshToken] = useState(0)
  const dataGeneration = useRef(0)
  const detailGeneration = useRef(0)
  const correctionLock = useRef(false)
  const queueRetryLock = useRef(false)
  const mounted = useRef(true)
  const [correcting, setCorrecting] = useState(false)
  const [correctionError, setCorrectionError] = useState<string>()
  const [uncertainCorrections, setUncertainCorrections] = useState<
    CorrectionIntent[]
  >([])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const [events, setEvents] = useState<EventSummary[]>([])
  const [queueLoading, setQueueLoading] = useState(true)
  const [queueError, setQueueError] = useState<string>()
  // Determina tanto la última incidencia (si no hay una en la URL) como el
  // conjunto que recorren las flechas de "Alerta anterior/siguiente".
  const [filter, setFilter] = useState<StatusFilter>('pending')
  // Lo único de `summary` que EVT-LIST confirma del lado del servidor (no
  // una cuenta de la página cargada): se guarda para mostrarlo tal cual.
  const [summary, setSummary] = useState<EventPage['summary']>()

  // Otro filtro: nada de la consulta anterior sigue en pantalla mientras
  // llega la nueva. Misma técnica que al cambiar de incidencia.
  const [stateFilter, setStateFilter] = useState(filter)
  if (stateFilter !== filter) {
    setStateFilter(filter)
    setEvents([])
    setQueueLoading(true)
    setQueueError(undefined)
    setSummary(undefined)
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
    setCorrectionError(undefined)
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
    detailGeneration.current += 1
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
          ? `La decisión sobre ${event.business.name} quedó registrada con tu cuenta.`
          : `La incidencia de ${event.business.name} ya tiene una decisión registrada. Revisa su estado actualizado.`,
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

  // `onSessionExpired` cambia con cada navegación (useNavigate). Como
  // dependencia del listado, abrir una fila lo reiniciaría sin motivo.
  const onSessionExpiredRef = useRef(onSessionExpired)
  useLayoutEffect(() => {
    onSessionExpiredRef.current = onSessionExpired
  }, [onSessionExpired])

  // EVT-LIST, con todas las páginas: sin bandeja ni "cargar más", las flechas
  // necesitan el conjunto completo del filtro para poder recorrerlo entero.
  // El reset de loading/error se difiere a un microtask: llamar setState de
  // forma síncrona en el cuerpo del efecto dispara un render en cascada
  // durante el commit (react-hooks/set-state-in-effect).
  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    const generation = dataGeneration.current
    void Promise.resolve().then(() => {
      if (cancelled) return
      setQueueLoading(true)
    })

    async function loadAllPages() {
      let cursor: string | undefined
      let combined: EventSummary[] = []
      let firstSummary: EventPage['summary']
      let hasMore = true
      while (hasMore) {
        const result = await listEvents(
          { ...listRequest(filter), cursor },
          controller.signal,
        )
        if (cancelled || generation !== dataGeneration.current) return
        combined = mergeEventPage(combined, result.items)
        if (firstSummary === undefined) firstSummary = result.summary
        cursor = result.next_cursor ?? undefined
        hasMore = cursor !== undefined
      }
      if (cancelled || generation !== dataGeneration.current) return
      setEvents(combined)
      setSummary(firstSummary)
      setQueueError(undefined)
    }

    loadAllPages()
      .catch((error: unknown) => {
        if (
          cancelled ||
          generation !== dataGeneration.current ||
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
        if (!cancelled) {
          queueRetryLock.current = false
          setQueueLoading(false)
        }
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [filter, queueRefreshToken])

  // Centro no tiene bandeja propia: sin incidencia en la URL, va directo a la
  // más reciente del filtro elegido.
  useEffect(() => {
    if (eventId || queueLoading || events.length === 0) return
    const latest = byRecency(events)[0]
    if (latest) {
      void navigate(`/centro/incidencias/${latest.id}`, { replace: true })
    }
  }, [eventId, queueLoading, events, navigate])

  // EVT-GET. `detailRefreshToken` permite reintentar sin cambiar de caso
  // (p. ej. cuando la evidencia está "processing"/"unavailable" y se quiere
  // volver a comprobar el estado del evento).
  useEffect(() => {
    if (!eventId) return
    let cancelled = false
    const generation = dataGeneration.current
    const detailRequest = ++detailGeneration.current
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
        if (
          cancelled ||
          generation !== dataGeneration.current ||
          detailRequest !== detailGeneration.current
        )
          return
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
          generation !== dataGeneration.current ||
          detailRequest !== detailGeneration.current ||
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
        if (
          !cancelled &&
          generation === dataGeneration.current &&
          detailRequest === detailGeneration.current
        )
          setDetailLoading(false)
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
      let decidedLabel = 'La incidencia'
      setEvents((current) => {
        const decidedEvent = current.find((e) => e.id === decidedEventId)
        if (decidedEvent) decidedLabel = decidedEvent.business.name
        // En "pendientes" ya no pertenece a esta lista: Centro solo muestra
        // lo que falta confirmar, no lo que acaba de decidirse aquí mismo.
        return filter === 'pending'
          ? current.filter((e) => e.id !== decidedEventId)
          : current.map((e) =>
              e.id === decidedEventId
                ? {
                    ...e,
                    review_status: result.review_status,
                    version: result.version,
                  }
                : e,
            )
      })
      if (!isStillSelected()) {
        setDecisionNotice({
          message: `La decisión sobre ${decidedLabel} quedó registrada.`,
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
        const decidedLabel =
          events.find((e) => e.id === decidedEventId)?.business.name ??
          'la incidencia'
        setDecisionNotice({
          message: `No se pudo confirmar la decisión sobre ${decidedLabel}: ${describeApiError(error)} Ábrela para revisar su estado.`,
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

  // Más reciente primero: así "la última alerta registrada" es siempre la
  // primera que se ve, sin depender del orden de severidad que usa el servidor.
  async function submitCorrection(intent: CorrectionIntent) {
    if (
      correctionLock.current ||
      !online ||
      intent.sessionRevision !== getSessionRevision()
    )
      return
    correctionLock.current = true
    setCorrecting(true)
    setCorrectionError(undefined)
    setDecisionNotice(undefined)
    dataGeneration.current += 1
    let detailRequest = ++detailGeneration.current
    const current = () =>
      mounted.current && intent.sessionRevision === getSessionRevision()
    const selected = () =>
      selectedEventIdRef.current === intent.eventId &&
      detailRequest === detailGeneration.current
    const reportError = (message: string) => {
      if (selectedEventIdRef.current === intent.eventId)
        setCorrectionError(message)
      else
        setDecisionNotice({
          message: message + ' Incidencia: ' + intent.eventId + '.',
          failed: true,
        })
    }
    try {
      await correctDecision(intent)
      if (!current()) return
      setUncertainCorrections((items) =>
        items.filter((item) => item.eventId !== intent.eventId),
      )
      if (selectedEventIdRef.current === intent.eventId) {
        detailRequest = ++detailGeneration.current
        setDetailLoading(false)
      }
      setDecisionNotice({
        message:
          selectedEventIdRef.current === intent.eventId
            ? 'Decisión corregida correctamente.'
            : 'Se corrigió correctamente la decisión de la incidencia ' +
              intent.eventId +
              '.',
        failed: false,
      })
      try {
        const fresh = await getEvent(intent.eventId)
        if (!current()) return
        if (
          fresh.event.id !== intent.eventId ||
          fresh.event.version < intent.expectedVersion + 1
        )
          throw new Error('Detalle desactualizado')
        if (selected()) {
          setDetail(fresh.event)
          setActivity(fresh.activity)
          setDetailError(undefined)
        }
      } catch {
        if (!current()) return
        if (selected()) {
          setDetail(null)
          setDetailError(
            'No se pudo actualizar el detalle de la incidencia. Vuelve a consultarlo.',
          )
        }
        setDecisionNotice({
          message:
            selectedEventIdRef.current === intent.eventId
              ? 'Decisión corregida correctamente.'
              : 'Se corrigió la incidencia ' +
                intent.eventId +
                ', pero no se pudo actualizar su detalle. Vuelve a consultarla.',
          failed: selectedEventIdRef.current !== intent.eventId,
        })
      }
    } catch (error) {
      if (!current()) return
      if (isUncertainFailure(error)) {
        setUncertainCorrections((items) => [
          ...items.filter((item) => item.eventId !== intent.eventId),
          intent,
        ])
        reportError(
          'No se pudo confirmar el resultado de la corrección. Se consultará el estado; puedes reintentar la misma operación.',
        )
        try {
          const fresh = await getEvent(intent.eventId)
          if (
            current() &&
            selected() &&
            fresh.event.id === intent.eventId &&
            fresh.event.version >= intent.expectedVersion
          ) {
            setDetail(fresh.event)
            setActivity(fresh.activity)
          }
        } catch {
          /* El resultado sigue siendo incierto. */
        }
      } else if (
        error instanceof ApiError &&
        (error.code === 'VERSION_CONFLICT' ||
          error.code === 'TRANSITION_NOT_ALLOWED')
      ) {
        setUncertainCorrections((items) =>
          items.filter((item) => item.eventId !== intent.eventId),
        )
        try {
          const fresh = await getEvent(intent.eventId)
          if (!current()) return
          if (selected() && fresh.event.id === intent.eventId) {
            setDetail(fresh.event)
            setActivity(fresh.activity)
          }
          reportError(
            'La incidencia cambió. Revisa la información actual antes de iniciar otra corrección.',
          )
        } catch {
          if (!current()) return
          if (selected()) {
            setDetail(null)
            setDetailError(
              'La incidencia cambió y no se pudo actualizar. Vuelve a consultar antes de continuar.',
            )
          }
          reportError(
            'La incidencia cambió y no se pudo actualizar. Vuelve a consultar antes de continuar.',
          )
        }
      } else if (
        error instanceof ApiError &&
        error.code === 'IDEMPOTENCY_CONFLICT'
      ) {
        setUncertainCorrections((items) => [
          ...items.filter((item) => item.eventId !== intent.eventId),
          intent,
        ])
        reportError(
          'Conflicto de idempotencia: la solicitud podría seguir en curso. Consulta el estado y reintenta la misma operación más tarde.',
        )
      } else {
        setUncertainCorrections((items) =>
          items.filter((item) => item.eventId !== intent.eventId),
        )
        reportError(describeApiError(error))
      }
    } finally {
      correctionLock.current = false
      if (current()) {
        setCorrecting(false)
        setQueueRefreshToken((value) => value + 1)
      }
    }
  }

  async function handleCorrect(target: DecisionTarget, reason: string) {
    if (
      correctionLock.current ||
      !online ||
      !selectedDetail ||
      selectedEventIdRef.current !== target.eventId ||
      selectedDetail.id !== target.eventId ||
      selectedDetail.version !== target.version ||
      !canCorrect(selectedDetail) ||
      uncertainCorrections.some((item) => item.eventId === target.eventId)
    ) {
      setCorrectionError(
        'La incidencia cambió o existe una operación pendiente. Revisa su estado antes de continuar.',
      )
      return
    }
    const intent = createCorrectionIntent(
      selectedDetail,
      reason,
      getSessionRevision(),
    )
    await submitCorrection(intent)
  }

  const visibleEvents = byRecency(events)
  const basePath = '/centro'

  // Flechas: moverse a la anterior/siguiente del filtro elegido sin pasar por
  // una bandeja (Centro no tiene una). Si la incidencia abierta no está en
  // esta página (p. ej. llegó desde Historial, o se acaba de decidir), no hay
  // con qué comparar y las flechas quedan deshabilitadas.
  const currentIndex = visibleEvents.findIndex((e) => e.id === eventId)
  const previousEvent =
    currentIndex > 0 ? visibleEvents[currentIndex - 1] : null
  const nextEvent =
    currentIndex >= 0 && currentIndex < visibleEvents.length - 1
      ? visibleEvents[currentIndex + 1]
      : null
  // `summary.pending_count` del servidor solo es el total real cuando el
  // filtro es "pending" (para los demás, el backend lo calcularía en 0);
  // fuera de ahí, se usa el tamaño de la página cargada.
  const total =
    filter === 'pending'
      ? (summary?.pending_count ?? visibleEvents.length)
      : visibleEvents.length
  const navigation = {
    previousHref:
      !queueError && !queueLoading && previousEvent
        ? `${basePath}/incidencias/${previousEvent.id}`
        : null,
    nextHref:
      !queueError && !queueLoading && nextEvent
        ? `${basePath}/incidencias/${nextEvent.id}`
        : null,
    label: queueError
      ? 'Listado desactualizado'
      : queueLoading
        ? 'Actualizando listado…'
        : currentIndex >= 0
          ? `Alerta ${currentIndex + 1} de ${total}`
          : 'Alerta fuera de la cola',
  }

  function handleFilterChange(next: StatusFilter) {
    setFilter(next)
    // La incidencia abierta puede no estar en el nuevo filtro: en vez de
    // mostrarla "fuera de la cola", se suelta el id de la URL para que, al
    // cargar la nueva lista, el efecto de redirección lleve a la más
    // reciente de ese filtro (misma ruta que al entrar sin incidencia).
    if (eventId) void navigate(basePath, { replace: true })
  }

  return (
    <main className="flex flex-1 flex-col gap-4 p-4 sm:p-6">
      {queueError ? (
        <div role="alert" className="text-sm text-danger-600">
          <p>
            No se pudo actualizar el listado de incidencias y sus contadores.
          </p>
          <button
            type="button"
            className="mt-2 underline disabled:opacity-50"
            disabled={queueLoading}
            onClick={() => {
              if (queueRetryLock.current || queueLoading) return
              queueRetryLock.current = true
              setQueueLoading(true)
              setQueueRefreshToken((value) => value + 1)
            }}
          >
            Volver a consultar el listado
          </button>
        </div>
      ) : null}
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
              className="rounded-xl font-semibold underline outline-none hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger-600"
            >
              Ábrela para comprobarlo
            </Link>
          </p>
        ))}
      {!selectedDetail ? (
        // Con un caso abierto, el filtro vive junto a las flechas de
        // navegación en EvidencePanel. Sin eso que mostrar (cargando, vacío
        // o con error), se mantiene aquí para no dejar al operador sin forma
        // de cambiarlo.
        <StatusFilterDropdown value={filter} onChange={handleFilterChange} />
      ) : null}
      {!eventId && !queueLoading && queueError ? null : !eventId &&
        !queueLoading &&
        events.length === 0 ? (
        <p className="text-sm text-neutral-500">
          No hay incidencias para este filtro.
        </p>
      ) : detailLoading || (!detailError && !selectedDetail) ? (
        <p role="status" className="text-sm text-neutral-500">
          Cargando incidencia…
        </p>
      ) : detailError ? (
        <div role="alert" className="text-sm text-danger-600">
          <p>{detailError}</p>
          <button
            type="button"
            className="mt-2 underline"
            onClick={() => setDetailRefreshToken((value) => value + 1)}
          >
            Volver a consultar
          </button>
        </div>
      ) : selectedDetail ? (
        <div className="flex min-w-0 flex-1 flex-col gap-4 lg:flex-row lg:items-start">
          <EvidencePanel
            key={selectedDetail.id}
            event={selectedDetail}
            evidence={selectedEvidence}
            evidenceError={evidenceError}
            onRetryEvidence={() => setEvidenceRequestToken((t) => t + 1)}
            onRetryEvent={() => setDetailRefreshToken((t) => t + 1)}
            onDecide={handleDecide}
            onCorrect={handleCorrect}
            correcting={correcting}
            correctionError={correctionError}
            uncertainCorrection={uncertainCorrections.find(
              (intent) => intent.eventId === selectedDetail.id,
            )}
            onRetryCorrection={() => {
              const intent = uncertainCorrections.find(
                (item) => item.eventId === selectedDetail.id,
              )
              if (intent && intent.sessionRevision === getSessionRevision())
                void submitCorrection(intent)
            }}
            deciding={deciding}
            decideError={decideError}
            uncertainIntent={uncertainIntents.find(
              (intent) => intent.eventId === selectedDetail.id,
            )}
            onRetryUncertain={() => void handleResolveUncertain('retry')}
            onCheckUncertain={() => void handleResolveUncertain('check')}
            online={online}
            navigation={navigation}
            filter={filter}
            onFilterChange={handleFilterChange}
          />
          <ContextPanel
            key={`${selectedDetail.id}-context`}
            event={selectedDetail}
            activity={activity}
            className="flex"
          />
        </div>
      ) : null}
    </main>
  )
}
