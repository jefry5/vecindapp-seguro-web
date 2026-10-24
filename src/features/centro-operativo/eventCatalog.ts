import type { ReviewStatus, Severity } from './types'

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

/**
 * Motivos de descarte mostrados en Figma web (639:2925 → "09 · Motivo de
 * descarte · Atraco", nodo 539:17746). El código enviado al servidor
 * (`code`) es una propuesta propia, no un catálogo ratificado por ME-68
 * (contratos-api.md línea 3816): debe confirmarse antes de considerar esta
 * integración completa.
 */
export const DISCARD_REASONS: { code: string; label: string }[] = [
  { code: 'no_risk_observed', label: 'No se observa una situación de riesgo' },
  {
    code: 'insufficient_evidence',
    label: 'La evidencia no permite confirmar el evento',
  },
]
