import { describeReviewStatus, describeSeverity } from '@/shared/eventCatalog'
import type { ReviewStatus, Severity } from './types'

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

export function describeDiscardReason(code: string): string {
  return (
    DISCARD_REASONS.find((reason) => reason.code === code)?.label ??
    `Motivo no catalogado (${code})`
  )
}

/**
 * Etiqueta del caso en la cola y en el detalle. Mientras está pendiente manda
 * la severidad; decidido, el resultado. Pendiente no implica urgente.
 */
export function describeCaseStatus(
  severity: Severity,
  status: ReviewStatus,
): string {
  return status === 'pending'
    ? `${describeSeverity(severity).toUpperCase()} · PENDIENTE`
    : describeReviewStatus(status).toUpperCase()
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

export function caseStatusInk(
  severity: Severity,
  status: ReviewStatus,
): string {
  return status === 'pending' ? SEVERITY_INK[severity] : REVIEW_INK[status]
}

/** Fecha y hora en la zona horaria del navegador; vacío si la API no la da. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })
}
