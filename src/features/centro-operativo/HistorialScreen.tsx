import { useEffect, useState } from 'react'
import { useOperatorSession } from '@/shared/context/OperatorSessionContext'
import { ApiError, describeApiError } from '@/shared/api/httpClient'
import { listEvents, type ListEventsFilter } from './api'
import { QueuePanel } from './components/QueuePanel'
import type { StatusFilter } from './eventCatalog'
import type { EventSummary } from './types'

function listRequest(filter: StatusFilter, query: string): ListEventsFilter {
  return {
    reviewStatus: filter === 'all' ? undefined : filter,
    q: query || undefined,
  }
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

// Registro completo de incidencias, para buscar y filtrar (no para decidir:
// al elegir una fila se entra al visor de Centro de vigilancia, con su video,
// su mapa y —si sigue pendiente— sus acciones de confirmar/descartar).
export function HistorialScreen() {
  const { onSessionExpired } = useOperatorSession()
  const [events, setEvents] = useState<EventSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [filter, setFilter] = useState<StatusFilter>('all')
  const [query, setQuery] = useState('')
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadMoreError, setLoadMoreError] = useState<string>()
  const [refreshing, setRefreshing] = useState(false)
  const [refreshResult, setRefreshResult] = useState<{ error?: string }>()

  const listKey = `${filter}|${query}`
  const [stateListKey, setStateListKey] = useState(listKey)
  if (stateListKey !== listKey) {
    setStateListKey(listKey)
    setEvents([])
    setNextCursor(null)
    setLoadingMore(false)
    setLoadMoreError(undefined)
    setRefreshing(false)
    setRefreshResult(undefined)
    setLoading(true)
    setError(undefined)
  }

  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      setLoading(true)
      setError(undefined)
    })
    listEvents(listRequest(filter, query), controller.signal)
      .then((result) => {
        setEvents(mergeEventPage([], result.items))
        setNextCursor(result.next_cursor)
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError')
          return
        if (caught instanceof ApiError && caught.status === 401) {
          onSessionExpired()
          return
        }
        setError(describeApiError(caught))
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [filter, query, onSessionExpired])

  async function handleLoadMore() {
    if (!nextCursor || loadingMore) return
    setLoadingMore(true)
    setLoadMoreError(undefined)
    try {
      const result = await listEvents({
        ...listRequest(filter, query),
        cursor: nextCursor,
      })
      setEvents((current) => mergeEventPage(current, result.items))
      setNextCursor(result.next_cursor)
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        onSessionExpired()
        return
      }
      setLoadMoreError(describeApiError(caught))
    } finally {
      setLoadingMore(false)
    }
  }

  async function handleRefresh() {
    if (loading || refreshing) return
    setRefreshing(true)
    setRefreshResult(undefined)
    try {
      const result = await listEvents(listRequest(filter, query))
      setEvents(mergeEventPage([], result.items))
      setNextCursor(result.next_cursor)
      setLoadMoreError(undefined)
      setError(undefined)
      setRefreshResult({})
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        onSessionExpired()
        return
      }
      setRefreshResult({ error: describeApiError(caught) })
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <main className="flex flex-1 flex-col gap-4 p-4 sm:p-6">
      <QueuePanel
        events={events}
        filter={filter}
        onFilterChange={setFilter}
        onSearch={setQuery}
        loading={loading}
        error={error}
        hasMore={nextCursor !== null}
        loadingMore={loadingMore}
        loadMoreError={loadMoreError}
        onLoadMore={() => void handleLoadMore()}
        refreshing={refreshing}
        refreshResult={refreshResult}
        refreshBlocked={false}
        onRefresh={() => void handleRefresh()}
        basePath="/centro"
      />
    </main>
  )
}
