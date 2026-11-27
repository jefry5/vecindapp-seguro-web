import { describeEventType } from '@/shared/eventCatalog'
import {
  AlertTriangleIcon,
  CameraIcon,
  CheckCircleIcon,
  LocationPinIcon,
  XCircleIcon,
} from '@/shared/components/icons'
import {
  caseStatusBadge,
  describeCaseStatus,
  describeDiscardReason,
  formatDateTime,
} from '../eventCatalog'
import type { ActivityEntry, EventDetail } from '../types'

/** Punto de la línea de tiempo: color por tipo de evento del caso. */
function ActivityMarker({ entry }: { entry: ActivityEntry }) {
  if (entry.kind === 'decision_recorded') {
    return entry.outcome === 'confirmed' ? (
      <CheckCircleIcon className="size-4 shrink-0 text-success-600" />
    ) : (
      <XCircleIcon className="size-4 shrink-0 text-neutral-500" />
    )
  }
  return (
    <span
      aria-hidden="true"
      className="mx-[3px] mt-1.5 size-2 shrink-0 rounded-full bg-brand-600"
    />
  )
}

type ContextPanelProps = {
  event: EventDetail
  activity: ActivityEntry[]
  className?: string
}

// Alrededor del punto, en grados (~250 m de lado): suficiente para ubicar el
// negocio en su cuadra sin pedir un nivel de zoom que GEO-POINT no promete.
const BBOX_DELTA = 0.0025

function osmEmbedUrl(latitude: number, longitude: number): string {
  const params = new URLSearchParams({
    bbox: [
      longitude - BBOX_DELTA,
      latitude - BBOX_DELTA,
      longitude + BBOX_DELTA,
      latitude + BBOX_DELTA,
    ].join(','),
    layer: 'mapnik',
    marker: `${latitude},${longitude}`,
  })
  return `https://www.openstreetmap.org/export/embed.html?${params.toString()}`
}

function osmLinkUrl(latitude: number, longitude: number): string {
  return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`
}

// Tipos de ActivityKind de FastAPI. `outcome` y `reason` solo llegan en
// `decision_recorded`; sin ellos no se deduce qué se decidió.
function describeActivity(entry: ActivityEntry): string {
  switch (entry.kind) {
    case 'detection_received':
      return 'Incidencia recibida'
    case 'decision_recorded':
      if (entry.outcome === 'confirmed') return 'Incidencia confirmada'
      if (entry.outcome === 'dismissed') {
        return entry.reason
          ? `Incidencia descartada · ${describeDiscardReason(entry.reason)}`
          : 'Incidencia descartada'
      }
      return 'Decisión registrada'
    case 'correction_recorded':
      return 'Corrección registrada'
    default:
      return `Actividad (${entry.kind})`
  }
}

// En una corrección, FastAPI guarda en `observation` el motivo de la corrección.
function observationLabel(entry: ActivityEntry): string {
  return entry.kind === 'correction_recorded' ? 'Motivo' : 'Observación'
}

// Figma: Location / Context (538:999 desktop, acción map/activity móvil).
// El mapa va incrustado y a la vista: un policía necesita la ubicación de
// inmediato, no tras un clic a otra pantalla. contratos-api.md (GEO-POINT/
// ROUTE) no ratifica un proveedor de pago para la API del servidor; el embed
// público de OpenStreetMap (sin clave ni cuenta) no exige esa decisión.
export function ContextPanel({
  event,
  activity,
  className,
}: ContextPanelProps) {
  return (
    <section
      className={`flex w-full flex-col gap-3.5 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm lg:w-96 lg:shrink-0 ${className ?? ''}`}
      aria-label="Contexto del evento"
    >
      <div
        className={`flex items-start gap-3 rounded-lg p-3 ${
          event.review_status === 'pending' && event.severity === 'high'
            ? 'bg-danger-50'
            : 'bg-neutral-50'
        }`}
      >
        {event.review_status === 'pending' && event.severity === 'high' ? (
          <AlertTriangleIcon className="mt-1 size-6 shrink-0 text-danger-600" />
        ) : null}
        <div className="flex flex-1 flex-col gap-1">
          <span
            className={`inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${caseStatusBadge(event.severity, event.review_status)}`}
          >
            {describeCaseStatus(event.severity, event.review_status)}
          </span>
          <p className="text-lg font-semibold text-neutral-900">
            {describeEventType(event.type)}
          </p>
          <p className="flex items-center gap-1 text-[13px] text-neutral-700">
            <CameraIcon className="size-3.5 shrink-0 text-neutral-500" />
            {event.camera.name} · {event.camera.zone}
          </p>
          <p className="text-[13px] text-neutral-500">
            {new Date(event.occurred_at).toLocaleString('es-PE')}
          </p>
        </div>
      </div>

      <h2 className="text-xs font-bold tracking-wide text-neutral-500 uppercase">
        Ubicación del evento
      </h2>
      {event.business.point ? (
        <>
          <iframe
            title={`Mapa de ${event.business.name}`}
            className="aspect-video min-h-56 w-full rounded-lg border border-neutral-200"
            src={osmEmbedUrl(
              event.business.point.latitude,
              event.business.point.longitude,
            )}
          />
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-base font-semibold text-neutral-900">
                <LocationPinIcon className="size-4 shrink-0 text-neutral-500" />
                {event.business.name}
              </p>
              {event.business.address_label ? (
                <p className="pl-5.5 text-sm text-neutral-500">
                  {event.business.address_label}
                </p>
              ) : null}
            </div>
            <a
              href={osmLinkUrl(
                event.business.point.latitude,
                event.business.point.longitude,
              )}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 rounded-xl text-sm font-semibold text-brand-700 outline-none hover:text-brand-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              Ver completo ↗
            </a>
          </div>
        </>
      ) : (
        <>
          <p className="flex aspect-video min-h-56 w-full items-center justify-center rounded-lg bg-neutral-50 text-center text-sm text-neutral-500">
            Este negocio no tiene coordenadas registradas.
          </p>
          <p className="flex items-center gap-1.5 text-base font-semibold text-neutral-900">
            <LocationPinIcon className="size-4 shrink-0 text-neutral-500" />
            {event.business.name}
          </p>
          {event.business.address_label ? (
            <p className="pl-5.5 text-sm text-neutral-500">
              {event.business.address_label}
            </p>
          ) : null}
        </>
      )}

      <h2 className="text-xs font-bold tracking-wide text-neutral-500 uppercase">
        Actividad del caso
      </h2>
      <ul className="flex flex-col gap-3 text-[13px] text-neutral-500">
        {activity.map((entry, index) => (
          <li key={index} className="flex gap-2">
            <ActivityMarker entry={entry} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span>
                {[
                  formatDateTime(entry.occurred_at),
                  describeActivity(entry),
                  entry.actor_name,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {entry.observation ? (
                <span className="break-words whitespace-pre-line text-neutral-700">
                  {observationLabel(entry)}: {entry.observation}
                </span>
              ) : null}
            </div>
          </li>
        ))}
        {activity.length === 0 ? <li>Sin actividad registrada.</li> : null}
      </ul>
    </section>
  )
}
