import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  ApiError,
  describeApiError,
  getSessionRevision,
  subscribeSession,
} from '@/shared/api/httpClient'
import { describeEventType } from '@/shared/eventCatalog'
import { getEvent, listEvents } from './api'
import type { EventPage, EventSummary, Severity } from './types'
import type { MapPoint } from './components/IncidentsMap'

// Periodic list refresh and focus freshness threshold; coordinates expire independently.
export const REFRESH_INTERVAL_MS = 30_000
export const GEO_TTL_MS = 5 * 60_000
export const GEO_CONCURRENCY = 4
const colors: Record<Severity, string> = {
  high: '#d72e42',
  medium: '#9b5a00',
  low: '#667085',
}
type Geo =
  | { kind: 'point'; point: MapPoint }
  | { kind: 'missing' | 'invalid' | 'changed' | 'failed' }
export type DashboardState = {
  page?: EventPage
  updatedAt?: number
  error?: string
  refreshing: boolean
  geoLoading: boolean
  geo: Record<string, Geo>
}
const empty = (): DashboardState => ({
  refreshing: false,
  geoLoading: false,
  geo: {},
})

export function validatePage(page: EventPage): boolean {
  return (
    !!page.summary &&
    page.summary.scope === 'same_filters' &&
    Number.isSafeInteger(page.summary.pending_count) &&
    page.summary.pending_count >= 0 &&
    (page.next_cursor === null || typeof page.next_cursor === 'string') &&
    page.items.every(
      (item) =>
        item !== null &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.type === 'string' &&
        ['high', 'medium', 'low'].includes(item.severity) &&
        typeof item.occurred_at === 'string' &&
        typeof item.camera?.id === 'string' &&
        typeof item.camera?.name === 'string' &&
        typeof item.camera?.zone === 'string' &&
        typeof item.business?.name === 'string' &&
        typeof item.version === 'number' &&
        Number.isFinite(item.version) &&
        item.review_status === 'pending' &&
        typeof item.business?.id === 'string',
    )
  )
}

export function classifyGeo(
  item: EventSummary,
  detail: Awaited<ReturnType<typeof getEvent>>,
): Geo {
  const event = detail.event
  if (
    event.id !== item.id ||
    event.business?.id !== item.business.id ||
    typeof event.business.name !== 'string' ||
    typeof event.type !== 'string' ||
    !['high', 'medium', 'low'].includes(event.severity)
  )
    return { kind: 'failed' }
  if (event.review_status !== 'pending' || event.version !== item.version)
    return { kind: 'changed' }
  const point = event.business.point
  if (point === null) return { kind: 'missing' }
  if (
    !point ||
    typeof point.latitude !== 'number' ||
    typeof point.longitude !== 'number' ||
    !Number.isFinite(point.latitude) ||
    !Number.isFinite(point.longitude) ||
    Math.abs(point.latitude) > 90 ||
    Math.abs(point.longitude) > 180
  )
    return { kind: 'invalid' }
  return {
    kind: 'point',
    point: {
      id: item.id,
      latitude: point.latitude,
      longitude: point.longitude,
      title: event.business.name,
      subtitle: describeEventType(event.type),
      color: colors[event.severity],
    },
  }
}

// Shared by effect instances of one mounted dashboard, including StrictMode cleanup.
export function createGeoPool() {
  let running = 0
  const waiting: { signal: AbortSignal; run: () => Promise<void> }[] = []
  const drain = () => {
    while (running < GEO_CONCURRENCY && waiting.length) {
      const job = waiting.shift()
      if (!job || job.signal.aborted) continue
      running++
      void job.run().finally(() => {
        running--
        drain()
      })
    }
  }
  return {
    schedule(signal: AbortSignal, run: () => Promise<void>) {
      waiting.push({ signal, run })
      drain()
    },
    prune() {
      for (let i = waiting.length - 1; i >= 0; i--) {
        if (waiting[i]?.signal.aborted) waiting.splice(i, 1)
      }
    },
  }
}

// A cancelled request retains its slot until it settles, even across remounts.
const dashboardGeoPool = createGeoPool()

type GeoEntry = {
  item: EventSummary
  result?: Geo
  cachedAt?: number
  task?: {
    controller: AbortController
    started: boolean
    refreshAgain: boolean
  }
}

type DashboardDependencies = {
  list: (signal: AbortSignal) => Promise<EventPage>
  detail: (id: string, signal: AbortSignal) => ReturnType<typeof getEvent>
  isCurrent: () => boolean
  onExpired: () => void
  publish: (state: DashboardState) => void
  now: () => number
  pool: ReturnType<typeof createGeoPool>
}

// This controller is used by the hook and can be exercised with controlled requests.
export function createTableroController(deps: DashboardDependencies) {
  let active = true
  let main: AbortController | undefined
  let state = empty()
  let lastAttempt = 0
  const entries = new Map<string, GeoEntry>()
  const valid = () => active && deps.isCurrent()
  const publish = () => {
    if (valid()) deps.publish(state)
  }
  const set = (patch: Partial<DashboardState>) => {
    state = { ...state, ...patch }
    publish()
  }
  const compatible = (a: EventSummary, b: EventSummary) =>
    a.id === b.id && a.version === b.version && a.business.id === b.business.id
  const syncGeo = () => {
    const geo: Record<string, Geo> = {}
    for (const [id, entry] of entries) if (entry.result) geo[id] = entry.result
    set({
      geo,
      geoLoading: [...entries.values()].some((entry) => !!entry.task),
    })
  }
  const schedule = (entry: GeoEntry) => {
    if (!valid() || entry.task) return
    const task = {
      controller: new AbortController(),
      started: false,
      refreshAgain: false,
    }
    entry.task = task
    deps.pool.schedule(task.controller.signal, async () => {
      task.started = true
      let result: Geo
      try {
        const detail = await deps.detail(entry.item.id, task.controller.signal)
        result = classifyGeo(entry.item, detail)
      } catch (error) {
        if (!valid() || task.controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 401) {
          deps.onExpired()
          return
        }
        result = { kind: 'failed' }
      }
      if (
        !valid() ||
        task.controller.signal.aborted ||
        entries.get(entry.item.id) !== entry ||
        entry.task !== task
      )
        return
      entry.result = result
      entry.cachedAt =
        result.kind === 'failed' || result.kind === 'changed'
          ? undefined
          : deps.now()
      entry.task = undefined
      if (task.refreshAgain) schedule(entry)
      syncGeo()
    })
  }
  const reconcile = (page: EventPage, manual: boolean) => {
    const incoming = new Map(page.items.map((item) => [item.id, item]))
    for (const [id, entry] of entries) {
      const item = incoming.get(id)
      if (!item || !compatible(entry.item, item)) {
        entry.task?.controller.abort()
        entries.delete(id)
      }
    }
    deps.pool.prune()
    for (const [id, item] of incoming) {
      let entry = entries.get(id)
      if (!entry) {
        entry = { item }
        entries.set(id, entry)
      } else entry.item = item
      if (manual && entry.task?.started) entry.task.refreshAgain = true
      if (
        !entry.task &&
        (manual ||
          entry.cachedAt === undefined ||
          deps.now() - entry.cachedAt >= GEO_TTL_MS)
      )
        schedule(entry)
    }
    syncGeo()
  }
  const refresh = async (manual: boolean) => {
    if (!valid() || main) return
    const request = new AbortController()
    main = request
    lastAttempt = deps.now()
    set({ refreshing: true, error: undefined })
    try {
      const page = await deps.list(request.signal)
      if (!valid() || request.signal.aborted || main !== request) return
      if (!validatePage(page)) throw new Error('Invalid dashboard response')
      // Reconcile before publishing the new page to avoid displaying stale markers.
      state = {
        ...state,
        page,
        updatedAt: deps.now(),
        error: undefined,
        refreshing: false,
      }
      reconcile(page, manual)
    } catch (error) {
      if (!valid() || request.signal.aborted || main !== request) return
      if (error instanceof ApiError && error.status === 401) {
        deps.onExpired()
        return
      }
      set({
        refreshing: false,
        error:
          error instanceof ApiError && error.status >= 500
            ? 'El servicio no est\u00e1 disponible en este momento.'
            : describeApiError(error),
      })
    } finally {
      if (main === request) main = undefined
    }
  }
  return {
    refresh,
    resume() {
      if (deps.now() - lastAttempt >= REFRESH_INTERVAL_MS) void refresh(false)
    },
    dispose() {
      active = false
      main?.abort()
      for (const entry of entries.values()) entry.task?.controller.abort()
      entries.clear()
      deps.pool.prune()
    },
  }
}

export function useTablero(onSessionExpired: () => void) {
  const session = useSyncExternalStore(
    subscribeSession,
    getSessionRevision,
    getSessionRevision,
  )
  const [stored, setStored] = useState<{
    session: number
    data: DashboardState
  }>(() => ({ session, data: empty() }))
  const refreshRef = useRef<(manual: boolean) => void>(() => {})
  const state = stored.session === session ? stored.data : empty()
  useEffect(() => {
    const controller = createTableroController({
      list: (signal) => listEvents({ reviewStatus: 'pending' }, signal),
      detail: getEvent,
      isCurrent: () => getSessionRevision() === session,
      onExpired: onSessionExpired,
      publish: (data) => setStored({ session, data }),
      now: Date.now,
      pool: dashboardGeoPool,
    })
    refreshRef.current = (manual) => {
      void controller.refresh(manual)
    }
    void controller.refresh(false)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void controller.refresh(false)
    }, REFRESH_INTERVAL_MS)
    const resume = () => {
      if (document.visibilityState === 'visible') controller.resume()
    }
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      controller.dispose()
      window.clearInterval(timer)
      window.removeEventListener('focus', resume)
      document.removeEventListener('visibilitychange', resume)
      refreshRef.current = () => {}
    }
  }, [session, onSessionExpired])
  const refresh = useCallback(() => refreshRef.current(true), [])
  return { ...state, refresh }
}
