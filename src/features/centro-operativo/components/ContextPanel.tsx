import type { ActivityEntry, EventDetail } from '../types'

type ContextPanelProps = {
  event: EventDetail
  activity: ActivityEntry[]
  className?: string
}

const ACTIVITY_LABEL: Record<string, string> = {
  detection_received: 'Incidencia recibida',
  decision_confirmed: 'Incidencia confirmada',
  decision_dismissed: 'Incidencia descartada',
  correction_applied: 'Decisión corregida',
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
          <li key={index}>
            {new Date(entry.occurred_at).toLocaleTimeString('es-PE', {
              hour: '2-digit',
              minute: '2-digit',
            })}{' '}
            · {ACTIVITY_LABEL[entry.kind] ?? entry.kind}
            {entry.actor_name ? ` · ${entry.actor_name}` : ''}
          </li>
        ))}
        {activity.length === 0 ? <li>Sin actividad registrada.</li> : null}
      </ul>
    </section>
  )
}
