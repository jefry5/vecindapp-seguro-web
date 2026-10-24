// Catálogos de incidencias de contratos-api.md rev. 1.3, compartidos por
// centro-operativo (cola/detalle) y avisos (NTF-LIST): ambos renderizan
// EventSummary/Notice con los mismos tipos y prioridades.

export type Severity = 'high' | 'medium' | 'low'
export type ReviewStatus = 'pending' | 'confirmed' | 'dismissed'

// Solo possible_robbery/possible_multiple_robbery están ratificados
// (contratos-api.md línea 1432). Las etiquetas "Posible arma detectada" /
// "Posible violencia física" de Figma todavía no tienen código de tipo
// confirmado por ME-67/ME-68: se muestran mediante el valor crudo, nunca
// con un código inventado.
const KNOWN_EVENT_TYPES: Record<string, string> = {
  possible_robbery: 'Posible atraco',
  possible_multiple_robbery: 'Posible atraco múltiple',
}

export function describeEventType(type: string): string {
  return KNOWN_EVENT_TYPES[type] ?? `Evento detectado (${type})`
}

const SEVERITY_LABEL: Record<Severity, string> = {
  high: 'Urgente',
  medium: 'Media',
  low: 'Baja',
}

export function describeSeverity(severity: Severity): string {
  return SEVERITY_LABEL[severity] ?? severity
}

const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = {
  pending: 'Pendiente',
  confirmed: 'Confirmada',
  dismissed: 'Descartada',
}

export function describeReviewStatus(status: ReviewStatus): string {
  return REVIEW_STATUS_LABEL[status] ?? status
}
