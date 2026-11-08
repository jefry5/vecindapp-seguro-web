/**
 * Motivos de descarte que acepta REV-DECIDE, con las etiquetas de la web. Los
 * códigos son los de `VECINDAPP_DISMISSAL_REASONS` en FastAPI (catálogo aún
 * provisional en el backend y configurable por instancia): si cambian allí,
 * hay que cambiarlos aquí. Se envía `code`; `label` es solo para mostrar.
 */
export const DISCARD_REASONS = [
  { code: 'incorrect_detection', label: 'Detección incorrecta' },
  { code: 'no_risk_observed', label: 'No se observa riesgo' },
  { code: 'duplicate', label: 'Incidencia duplicada' },
  { code: 'other', label: 'Otro motivo' },
] as const

export type DiscardReason = (typeof DISCARD_REASONS)[number]['code']
