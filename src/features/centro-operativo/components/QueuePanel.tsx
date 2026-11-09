import { useEffect, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '@/shared/components/Button'
import { describeEventType, describeSeverity } from '@/shared/eventCatalog'
import { caseStatusInk, describeCaseStatus } from '../eventCatalog'
import type { EventSummary } from '../types'

type QueueFilter = 'all' | 'pending' | 'history'

type QueuePanelProps = {
  events: EventSummary[]
  selectedEventId?: string
  filter: QueueFilter
  onFilterChange: (filter: QueueFilter) => void
  onSearch: (query: string) => void
  loading: boolean
  error?: string
  /** Hay más páginas en el servidor (`next_cursor`). */
  hasMore: boolean
  loadingMore: boolean
  loadMoreError?: string
  onLoadMore: () => void
  refreshing: boolean
  /** Última actualización manual: sin `error`, terminó bien. */
  refreshResult?: { error?: string }
  /** Hay una decisión en curso: la lista no se actualiza hasta que termine. */
  refreshBlocked: boolean
  onRefresh: () => void
  /** El servidor no filtra "decididas": se ocultan en React las pendientes. */
  decidedOnly: boolean
  /** "/centro" o "/historial": a dónde enlaza cada fila ("/incidencias/:id"). */
  basePath: string
  className?: string
}

// Figma: Queue / Region (538:922 desktop, 538:18645 móvil).
export function QueuePanel({
  events,
  selectedEventId,
  filter,
  onFilterChange,
  onSearch,
  loading,
  error,
  hasMore,
  loadingMore,
  loadMoreError,
  onLoadMore,
  refreshing,
  refreshResult,
  refreshBlocked,
  onRefresh,
  decidedOnly,
  basePath,
  className,
}: QueuePanelProps) {
  const [query, setQuery] = useState('')

  // Debounce: evita una petición EVT-LIST por cada tecla.
  useEffect(() => {
    const timeout = setTimeout(() => onSearch(query), 300)
    return () => clearTimeout(timeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  function handleSearchChange(event: ChangeEvent<HTMLInputElement>) {
    setQuery(event.target.value)
  }

  return (
    <section
      className={`flex w-full flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-4 lg:w-80 lg:shrink-0 ${className ?? ''}`}
      aria-label="Bandeja de incidencias"
    >
      <h2 className="text-base font-semibold text-neutral-900">
        Bandeja de incidencias
      </h2>
      <div
        className="flex gap-1.5"
        role="tablist"
        aria-label="Filtro de incidencias"
      >
        <FilterTab
          label="Todas"
          active={filter === 'all'}
          onClick={() => onFilterChange('all')}
        />
        <FilterTab
          label="Pendientes"
          active={filter === 'pending'}
          onClick={() => onFilterChange('pending')}
        />
        <FilterTab
          label="Historial"
          active={filter === 'history'}
          onClick={() => onFilterChange('history')}
        />
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-[15px] font-semibold text-midnight-900">
          Buscar por evento o negocio
        </span>
        <input
          type="search"
          value={query}
          onChange={handleSearchChange}
          className="h-[52px] w-full rounded-xl border border-neutral-200 px-4 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-neutral-500">Orden: urgencia y fecha</p>
        <button
          type="button"
          disabled={loading || loadingMore || refreshing || refreshBlocked}
          title={
            refreshBlocked
              ? 'Disponible cuando termine la decisión en curso'
              : undefined
          }
          onClick={onRefresh}
          className="h-11 rounded-xl border border-neutral-200 bg-white px-3 text-sm font-semibold text-brand-700 disabled:opacity-50"
        >
          {refreshing
            ? 'Actualizando incidencias…'
            : refreshResult?.error
              ? 'Reintentar actualización'
              : 'Actualizar'}
        </button>
      </div>
      {refreshResult?.error ? (
        <p role="alert" className="text-[13px] text-danger-600">
          No se pudo actualizar. {refreshResult.error}
        </p>
      ) : refreshResult ? (
        <p role="status" className="text-[13px] text-neutral-500">
          Lista actualizada desde la primera página.
        </p>
      ) : null}
      {selectedEventId &&
      !loading &&
      !events.some((event) => event.id === selectedEventId) ? (
        <p className="text-[13px] text-neutral-500">
          La incidencia abierta no está en las filas cargadas: puede estar en
          otra página o fuera de este filtro.
        </p>
      ) : null}
      <div
        className="flex max-h-[500px] flex-col gap-1 overflow-y-auto"
        aria-live="polite"
      >
        {loading ? (
          <p className="text-sm text-neutral-500">Cargando incidencias…</p>
        ) : null}
        {error ? (
          <p role="alert" className="text-[13px] text-danger-600">
            {error}
          </p>
        ) : null}
        {!loading && !error && events.length === 0 ? (
          <p className="text-sm text-neutral-500">
            {hasMore
              ? 'Sin incidencias decididas en los registros consultados. Carga más para seguir buscando.'
              : 'No hay incidencias para este filtro.'}
          </p>
        ) : null}
        {events.map((event) => (
          <CaseRow
            key={event.id}
            event={event}
            selected={event.id === selectedEventId}
            basePath={basePath}
          />
        ))}
        {loadMoreError ? (
          <p role="alert" className="text-[13px] text-danger-600">
            No se pudo cargar la página siguiente. {loadMoreError}
          </p>
        ) : null}
        {!loading && !error && hasMore ? (
          <Button
            variant="secondary"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="shrink-0 disabled:opacity-50"
          >
            {loadingMore
              ? 'Cargando más…'
              : loadMoreError
                ? 'Reintentar'
                : 'Cargar más'}
          </Button>
        ) : null}
        {!loading && !error && events.length > 0 ? (
          <p className="text-[13px] text-neutral-500">
            {listStatus(events.length, hasMore, decidedOnly)}
          </p>
        ) : null}
      </div>
    </section>
  )
}

function listStatus(
  count: number,
  hasMore: boolean,
  decidedOnly: boolean,
): string {
  const shown = count === 1 ? '1 incidencia' : `${count} incidencias`
  if (!hasMore) return `Fin de resultados · ${shown}.`
  return decidedOnly
    ? `${shown} decididas en los registros consultados. Hay más por consultar.`
    : `Mostrando ${shown}. Hay más resultados.`
}

function FilterTab({
  label,
  active,
  onClick,
}: {
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`h-11 rounded-xl border px-3 text-sm font-semibold ${
        active
          ? 'border-brand-600 bg-brand-600 text-white'
          : 'border-neutral-200 bg-white text-brand-700'
      }`}
    >
      {label}
    </button>
  )
}

function relativeTime(iso: string): string {
  const minutes = Math.max(
    0,
    Math.round((Date.now() - new Date(iso).getTime()) / 60000),
  )
  if (minutes < 1) return 'Hace instantes'
  if (minutes < 60) return `Hace ${minutes} min`
  const hours = Math.round(minutes / 60)
  return `Hace ${hours} h`
}

function CaseRow({
  event,
  selected,
  basePath,
}: {
  event: EventSummary
  selected: boolean
  basePath: string
}) {
  const ink = caseStatusInk(event.severity, event.review_status)
  return (
    <Link
      to={`${basePath}/incidencias/${event.id}`}
      className={`flex min-h-24 w-full flex-col gap-0.5 rounded-lg border p-2 ${
        selected
          ? 'border-2 border-brand-600 bg-brand-50'
          : 'border-neutral-200 bg-white hover:bg-neutral-50'
      }`}
    >
      <p className={`text-xs font-semibold ${ink}`}>
        {describeCaseStatus(event.severity, event.review_status)}
      </p>
      <p className="text-sm font-semibold text-neutral-900">
        {describeEventType(event.type)}
      </p>
      <p className="text-[13px] text-neutral-700">
        {event.business.name} · {event.camera.zone}
      </p>
      <p className="text-xs font-medium text-neutral-700">
        {relativeTime(event.occurred_at)} · {event.id} ·{' '}
        {describeSeverity(event.severity)}
      </p>
    </Link>
  )
}
