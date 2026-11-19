import { describeDiscardReason, formatDateTime } from '../eventCatalog'
import type { ActivityEntry, EventDetail } from '../types'

type ContextPanelProps = {
  event: EventDetail
  activity: ActivityEntry[]
  className?: string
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
// El mapa queda pendiente: contratos-api.md (GEO-POINT/ROUTE) no ratifica
// proveedor ("Permisos y proveedor de mapa por stack/plan gratuito; no es
// API servidor"); no se elige uno aquí.
export function ContextPanel({
  event,
  activity,
  className,
}: ContextPanelProps) {
  return (
    <section
      className={`flex w-full flex-col gap-3.5 rounded-xl border border-neutral-200 bg-white p-5 lg:w-72 lg:shrink-0 ${className ?? ''}`}
      aria-label="Contexto del evento"
    >
      <h2 className="text-base font-semibold text-neutral-900">
        Ubicación del evento
      </h2>
      <div className="flex aspect-[5/4] w-full items-center justify-center rounded-lg bg-neutral-50 text-center text-xs text-neutral-500">
        Mapa pendiente: proveedor sin ratificar (GEO-POINT/ROUTE)
      </div>
      <p className="text-base font-semibold text-neutral-900">
        {event.business.name}
      </p>
      {event.business.address_label ? (
        <p className="text-sm text-neutral-500">
          {event.business.address_label}
        </p>
      ) : null}
      <button
        type="button"
        disabled
        title="Pendiente: proveedor de mapa sin ratificar"
        className="h-11 rounded-xl border border-neutral-200 bg-white px-5 text-sm font-semibold text-brand-700 opacity-50"
      >
        Abrir mapa
      </button>

      <h2 className="text-base font-semibold text-neutral-900">
        Actividad del caso
      </h2>
      <ul className="flex flex-col gap-1 text-[13px] text-neutral-500">
        {activity.map((entry, index) => (
          <li key={index} className="flex flex-col gap-0.5">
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
          </li>
        ))}
        {activity.length === 0 ? <li>Sin actividad registrada.</li> : null}
      </ul>
    </section>
  )
}
