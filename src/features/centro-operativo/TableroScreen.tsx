import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useOperatorSession } from '@/shared/context/OperatorSessionContext'
import { ApiError, describeApiError } from '@/shared/api/httpClient'
import { describeEventType } from '@/shared/eventCatalog'
import {
  ArrowRightIcon,
  HistoryIcon,
  ShieldIcon,
} from '@/shared/components/icons'
import { getEvent, listEvents } from './api'
import { CaseRow } from './components/QueuePanel'
import { IncidentsMap, type MapPoint } from './components/IncidentsMap'
import type { EventSummary, Severity } from './types'

// Mismos colores que las insignias de severidad del resto de la app
// (eventCatalog.ts), en hexadecimal porque Leaflet no entiende clases Tailwind.
const SEVERITY_COLOR: Record<Severity, string> = {
  high: '#d72e42',
  medium: '#9b5a00',
  low: '#667085',
}

// Vista de llegada tras iniciar sesión (antes era directo a /centro). Un
// historial de casos ya resueltos no tiene sentido como primera pantalla;
// esto da un resumen real (pendientes del ámbito) y accesos directos, sin
// duplicar la bandeja completa.
export function TableroScreen() {
  const navigate = useNavigate()
  const { account, onSessionExpired } = useOperatorSession()
  const [pendingCount, setPendingCount] = useState<number>()
  const [preview, setPreview] = useState<EventSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [mapPoints, setMapPoints] = useState<MapPoint[]>([])
  const [mapLoading, setMapLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      setLoading(true)
      setMapLoading(true)
      setError(undefined)
    })
    listEvents({ reviewStatus: 'pending' }, controller.signal)
      .then((result) => {
        setPreview(result.items.slice(0, 4))
        setPendingCount(result.summary?.pending_count)
        // El mapa necesita coordenadas por negocio, que EVT-LIST no trae: se
        // piden una por una (EVT-GET), acotado a esta misma página pendiente.
        return Promise.allSettled(
          result.items.map((item) => getEvent(item.id, controller.signal)),
        ).then((settled) => {
          if (controller.signal.aborted) return
          const points: MapPoint[] = []
          for (const outcome of settled) {
            if (outcome.status !== 'fulfilled') continue
            const { event } = outcome.value
            if (!event.business.point) continue
            points.push({
              id: event.id,
              latitude: event.business.point.latitude,
              longitude: event.business.point.longitude,
              title: event.business.name,
              subtitle: describeEventType(event.type),
              color: SEVERITY_COLOR[event.severity],
            })
          }
          setMapPoints(points)
        })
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
      .finally(() => {
        setLoading(false)
        setMapLoading(false)
      })
    return () => controller.abort()
  }, [onSessionExpired])

  const firstName = account?.name.split(' ')[0] ?? ''

  return (
    <main className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-neutral-900 sm:text-[28px]">
          Hola, {firstName}
        </h1>
        <p className="text-sm text-neutral-500">
          {account?.scope_label ?? 'Resumen de tu ámbito de vigilancia.'}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex items-center gap-4 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
          <p className="text-4xl font-bold text-danger-600">
            {loading ? '—' : (pendingCount ?? '—')}
          </p>
          <div>
            <p className="text-sm font-semibold text-neutral-900">
              Incidencias pendientes
            </p>
            <p className="text-xs text-neutral-500">
              Esperando confirmar o descartar
            </p>
          </div>
        </div>

        <Link
          to="/centro"
          className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-brand-900 p-5 text-white shadow-sm transition-colors outline-none hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          <div className="flex items-center gap-3">
            <ShieldIcon className="size-7 shrink-0" />
            <div>
              <p className="text-sm font-semibold">Centro de vigilancia</p>
              <p className="text-xs text-white/70">Revisar alertas en curso</p>
            </div>
          </div>
          <ArrowRightIcon className="size-5 shrink-0" />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:items-stretch">
        <section className="flex min-h-80 flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm lg:col-span-2">
          <h2 className="text-xs font-bold tracking-wide text-neutral-500 uppercase">
            Mapa de incidencias pendientes
          </h2>
          {mapLoading ? (
            <p className="text-sm text-neutral-500">Cargando mapa…</p>
          ) : mapPoints.length === 0 ? (
            <p className="flex flex-1 items-center justify-center rounded-lg bg-neutral-50 text-sm text-neutral-500">
              Ninguna pendiente tiene coordenadas registradas.
            </p>
          ) : (
            <IncidentsMap
              points={mapPoints}
              onSelect={(id) => void navigate(`/centro/incidencias/${id}`)}
              className="min-h-64 flex-1"
            />
          )}
        </section>

        <section className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xs font-bold tracking-wide text-neutral-500 uppercase">
              Más urgentes
            </h2>
            <Link
              to="/centro"
              className="rounded-xl text-sm font-semibold text-brand-700 outline-none hover:text-brand-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              Ver todas
            </Link>
          </div>
          {loading ? (
            <p className="text-sm text-neutral-500">Cargando…</p>
          ) : error ? (
            <p role="alert" className="text-sm text-danger-600">
              {error}
            </p>
          ) : preview.length === 0 ? (
            <p className="text-sm text-neutral-500">
              No hay incidencias pendientes en tu ámbito.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {preview.map((event) => (
                <CaseRow key={event.id} event={event} basePath="/centro" />
              ))}
            </div>
          )}
        </section>
      </div>

      <Link
        to="/historial"
        className="flex w-fit items-center gap-2 rounded-xl text-sm font-semibold text-brand-700 outline-none hover:text-brand-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      >
        <HistoryIcon className="size-4" />
        Ver historial de incidencias resueltas
      </Link>
    </main>
  )
}
