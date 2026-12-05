import { Link, useNavigate } from 'react-router'
import { useOperatorSession } from '@/shared/context/OperatorSessionContext'
import {
  ArrowRightIcon,
  HistoryIcon,
  ShieldIcon,
} from '@/shared/components/icons'
import { CaseRow } from './components/QueuePanel'
import { IncidentsMap } from './components/IncidentsMap'
import { useTablero } from './useTablero'

export function TableroScreen() {
  const navigate = useNavigate()
  const { onSessionExpired } = useOperatorSession()
  const { page, updatedAt, error, refreshing, geoLoading, geo, refresh } =
    useTablero(onSessionExpired)
  const preview = page?.items.slice(0, 4) ?? []
  const outcomes = Object.values(geo)
  const points = outcomes.flatMap((result) =>
    result.kind === 'point' ? [result.point] : [],
  )
  const failed = outcomes.filter((result) => result.kind === 'failed').length
  const unavailable = outcomes.some(
    (result) =>
      result.kind === 'failed' ||
      result.kind === 'invalid' ||
      result.kind === 'changed',
  )

  return (
    <main className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-neutral-500" role="status">
          {updatedAt
            ? `Datos principales actualizados a las ${new Date(updatedAt).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}.`
            : 'Datos principales aún no disponibles.'}
          {refreshing && page ? ' Actualizando…' : ''}
        </p>
        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-semibold text-brand-700 outline-none hover:text-brand-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:opacity-50"
        >
          {refreshing ? 'Actualizando…' : 'Actualizar tablero'}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger-600">
          {error}{' '}
          {page ? 'La información anterior puede estar desactualizada.' : ''}
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex items-center gap-4 border border-neutral-200 bg-white p-4">
          <p className="text-3xl font-semibold text-danger-600">
            {page?.summary?.pending_count ?? '—'}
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
          className="flex items-center justify-between gap-3 border border-neutral-200 bg-brand-900 p-4 text-white transition-colors outline-none hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          <div className="flex items-center gap-3">
            <ShieldIcon className="size-6 shrink-0" />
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
          {!page ? (
            <p className="text-sm text-neutral-500">
              {!error && 'Cargando datos del tablero…'}
            </p>
          ) : (
            <>
              {page.next_cursor && (
                <p className="text-xs text-neutral-500" role="status">
                  Se muestra una parte de las incidencias pendientes.
                </p>
              )}
              {geoLoading && (
                <p className="text-sm text-neutral-500" role="status">
                  Cargando ubicaciones…
                </p>
              )}
              {!geoLoading && unavailable && (
                <p className="text-sm text-neutral-500" role="status">
                  {failed === outcomes.length
                    ? 'No se pudo cargar el mapa de incidencias.'
                    : 'No se pudieron mostrar algunas incidencias.'}
                </p>
              )}
              {points.length > 0 ? (
                <IncidentsMap
                  points={points}
                  onSelect={(id) => void navigate(`/centro/incidencias/${id}`)}
                  className="min-h-64 flex-1"
                />
              ) : (
                !geoLoading &&
                !unavailable && (
                  <p className="flex flex-1 items-center justify-center rounded-lg bg-neutral-50 p-4 text-sm text-neutral-500">
                    {page.items.length === 0
                      ? 'No hay incidencias pendientes en esta página.'
                      : 'No hay ubicaciones disponibles.'}
                  </p>
                )
              )}
            </>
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
          {!page && !error ? (
            <p className="text-sm text-neutral-500">Cargando…</p>
          ) : !page ? null : preview.length === 0 ? (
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
