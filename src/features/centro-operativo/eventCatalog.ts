import { describeReviewStatus, describeSeverity } from '@/shared/eventCatalog'
import type { ReviewStatus, Severity } from './types'

/**
 * Mismo filtro de estado en Centro de vigilancia e Historial (EVT-LIST):
 * lo que las distingue es cómo se presentan, no qué pueden filtrar.
 */
export const STATUS_FILTERS = [
  { value: 'all', label: 'Todas' },
  { value: 'pending', label: 'Pendientes' },
  { value: 'confirmed', label: 'Confirmadas' },
  { value: 'dismissed', label: 'Descartadas' },
] as const

export type StatusFilter = (typeof STATUS_FILTERS)[number]['value']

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

// Insignia de estado (fondo tenue + texto) en la cola y en el detalle:
// mientras está pendiente manda la severidad; decidido, el resultado.
const SEVERITY_BADGE: Record<Severity, string> = {
  high: 'bg-danger-600/10 text-danger-600',
  medium: 'bg-warning-700/10 text-warning-700',
  low: 'bg-neutral-500/10 text-neutral-700',
}

const REVIEW_BADGE: Record<ReviewStatus, string> = {
  pending: '',
  confirmed: 'bg-success-600/10 text-success-600',
  dismissed: 'bg-neutral-500/10 text-neutral-500',
}

export function caseStatusBadge(
  severity: Severity,
  status: ReviewStatus,
): string {
  return status === 'pending' ? SEVERITY_BADGE[severity] : REVIEW_BADGE[status]
}

// Franja de color a la izquierda de cada fila de la bandeja: permite escanear
// la cola por urgencia sin leer cada etiqueta (patrón de sala de monitoreo).
const SEVERITY_ACCENT: Record<Severity, string> = {
  high: 'bg-danger-600',
  medium: 'bg-warning-700',
  low: 'bg-neutral-500',
}

const REVIEW_ACCENT: Record<ReviewStatus, string> = {
  pending: 'bg-neutral-200',
  confirmed: 'bg-success-600',
  dismissed: 'bg-neutral-200',
}

export function caseStatusAccent(
  severity: Severity,
  status: ReviewStatus,
): string {
  return status === 'pending'
    ? SEVERITY_ACCENT[severity]
    : REVIEW_ACCENT[status]
}

/** Fecha y hora en la zona horaria del navegador; vacío si la API no la da. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })
}
