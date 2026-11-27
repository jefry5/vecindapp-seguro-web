import { useEffect, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '@/shared/components/Button'
import {
  AlertTriangleIcon,
  CameraIcon,
  RefreshIcon,
  SearchIcon,
} from '@/shared/components/icons'
import { describeEventType, describeSeverity } from '@/shared/eventCatalog'
import {
  caseStatusAccent,
  caseStatusBadge,
  describeCaseStatus,
  type StatusFilter,
} from '../eventCatalog'
import type { EventSummary } from '../types'
import { StatusFilterDropdown } from './StatusFilterDropdown'

type QueuePanelProps = {
  events: EventSummary[]
  filter: StatusFilter
  onFilterChange: (filter: StatusFilter) => void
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
  /** Enlace de cada fila: lleva al visor de Centro de vigilancia. */
  basePath: string
  className?: string
}

// Figma: Queue / Region (538:922 desktop, 538:18645 móvil), con triage por
// severidad (franja de color) propio de un panel de monitoreo.
export function QueuePanel({
  events,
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
      className={`flex w-full flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm ${className ?? ''}`}
      aria-label="Historial de incidencias"
    >
      <h2 className="text-xs font-bold tracking-wide text-neutral-500 uppercase">
        Historial de incidencias
      </h2>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <StatusFilterDropdown value={filter} onChange={onFilterChange} />
          <label className="flex flex-1 flex-col gap-1.5">
            <span className="text-[15px] font-semibold text-midnight-900">
              Buscar por evento o negocio
            </span>
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-neutral-500" />
              <input
                type="search"
                value={query}
                onChange={handleSearchChange}
                className="h-[52px] w-full rounded-xl border border-neutral-200 pr-4 pl-11 text-[15px] hover:border-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              />
            </div>
          </label>
        </div>
        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <p className="text-[13px] text-neutral-500">
            Orden: más reciente primero
          </p>
          <button
            type="button"
            disabled={loading || loadingMore || refreshing || refreshBlocked}
            title={
              refreshBlocked
                ? 'Disponible cuando termine la decisión en curso'
                : undefined
            }
            onClick={onRefresh}
            className="flex h-11 items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 text-sm font-semibold text-brand-700 outline-none hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:pointer-events-none disabled:opacity-50"
          >
            <RefreshIcon
              className={`size-4 ${refreshing ? 'animate-spin' : ''}`}
            />
            {refreshing
              ? 'Actualizando…'
              : refreshResult?.error
                ? 'Reintentar'
                : 'Actualizar'}
          </button>
        </div>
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
      <div className="flex flex-col gap-3" aria-live="polite">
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
              ? 'Sin más incidencias para este filtro en lo ya consultado. Carga más para seguir buscando.'
              : 'No hay incidencias para este filtro.'}
          </p>
        ) : null}
        <ul className="flex flex-col divide-y divide-neutral-200">
          {events.map((event) => (
            <li key={event.id}>
              <HistoryRow event={event} basePath={basePath} />
            </li>
          ))}
        </ul>
        {loadMoreError ? (
          <p role="alert" className="text-[13px] text-danger-600">
            No se pudo cargar la página siguiente. {loadMoreError}
          </p>
        ) : null}
        {!loading && !error && hasMore ? (
          <Button
            variant="secondary"
            fullWidth={false}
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
            {listStatus(events.length, hasMore)}
          </p>
        ) : null}
      </div>
    </section>
  )
}

function listStatus(count: number, hasMore: boolean): string {
  const shown = count === 1 ? '1 incidencia' : `${count} incidencias`
  return hasMore
    ? `Mostrando ${shown}. Hay más resultados.`
    : `Fin de resultados · ${shown}.`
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

/** También la usa TableroScreen para su vista previa de pendientes urgentes. */
export function CaseRow({
  event,
  basePath,
}: {
  event: EventSummary
  basePath: string
}) {
  const badge = caseStatusBadge(event.severity, event.review_status)
  const accent = caseStatusAccent(event.severity, event.review_status)
  const isUrgent =
    event.review_status === 'pending' && event.severity === 'high'
  return (
    <Link
      to={`${basePath}/incidencias/${event.id}`}
      className="flex min-h-24 w-full min-w-0 overflow-hidden rounded-lg border border-neutral-200 bg-white outline-none hover:border-neutral-300 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
    >
      <span aria-hidden="true" className={`w-1.5 shrink-0 ${accent}`} />
      <span className="flex min-w-0 flex-1 flex-col gap-1 p-2">
        <span className="flex items-center gap-1.5">
          <span
            className={`inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge}`}
          >
            {describeCaseStatus(event.severity, event.review_status)}
          </span>
          {isUrgent ? (
            <AlertTriangleIcon className="size-3.5 shrink-0 text-danger-600" />
          ) : null}
        </span>
        <span className="text-sm font-semibold text-neutral-900">
          {describeEventType(event.type)}
        </span>
        <span className="flex items-center gap-1 truncate text-[13px] text-neutral-700">
          <CameraIcon className="size-3.5 shrink-0 text-neutral-500" />
          {event.business.name} · {event.camera.zone}
        </span>
        <span className="text-xs font-medium text-neutral-500">
          {relativeTime(event.occurred_at)} · {describeSeverity(event.severity)}
        </span>
      </span>
    </Link>
  )
}

/** Fila densa de una sola columna para Historial, como un registro de navegación. */
function HistoryRow({
  event,
  basePath,
}: {
  event: EventSummary
  basePath: string
}) {
  const badge = caseStatusBadge(event.severity, event.review_status)
  const accent = caseStatusAccent(event.severity, event.review_status)
  return (
    <Link
      to={`${basePath}/incidencias/${event.id}`}
      className="flex items-center gap-3 px-2 py-3 outline-none hover:bg-neutral-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
    >
      <span
        aria-hidden="true"
        className={`size-2 shrink-0 rounded-full ${accent}`}
      />
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className="truncate text-sm font-semibold text-neutral-900">
          {describeEventType(event.type)}
        </span>
        <span
          className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge}`}
        >
          {describeCaseStatus(event.severity, event.review_status)}
        </span>
      </span>
      <span className="hidden shrink-0 truncate text-xs text-neutral-500 sm:block">
        {event.business.name} · {event.camera.zone}
      </span>
      <span className="shrink-0 text-xs text-neutral-500">
        {relativeTime(event.occurred_at)}
      </span>
    </Link>
  )
}
