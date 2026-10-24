import { useEffect, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import { describeEventType, describeSeverity } from '@/shared/eventCatalog'
import type { EventSummary, ReviewStatus, Severity } from '../types'

type QueueFilter = 'all' | 'pending' | 'history'

type QueuePanelProps = {
  events: EventSummary[]
  selectedEventId?: string
  filter: QueueFilter
  onFilterChange: (filter: QueueFilter) => void
  onSearch: (query: string) => void
  loading: boolean
  error?: string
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
      <p className="text-[13px] text-neutral-500">Orden: urgencia y fecha</p>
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
            No hay incidencias para este filtro.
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
      </div>
    </section>
  )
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

const SEVERITY_INK: Record<Severity, string> = {
  high: 'text-danger-600',
  medium: 'text-warning-700',
  low: 'text-neutral-500',
}

const REVIEW_INK: Record<ReviewStatus, string> = {
  pending: '',
  confirmed: 'text-success-600',
  dismissed: 'text-neutral-500',
}

function statusLabel(event: EventSummary): string {
  if (event.review_status === 'confirmed') return 'CONFIRMADA'
  if (event.review_status === 'dismissed') return 'DESCARTADA'
  return event.severity === 'high' ? 'URGENTE · NUEVA' : 'MEDIA · PENDIENTE'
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
  const ink =
    event.review_status === 'pending'
      ? SEVERITY_INK[event.severity]
      : REVIEW_INK[event.review_status]
  return (
    <Link
      to={`${basePath}/incidencias/${event.id}`}
      className={`flex min-h-24 w-full flex-col gap-0.5 rounded-lg border p-2 ${
        selected
          ? 'border-2 border-brand-600 bg-brand-50'
          : 'border-neutral-200 bg-white hover:bg-neutral-50'
      }`}
    >
      <p className={`text-xs font-semibold ${ink}`}>{statusLabel(event)}</p>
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
