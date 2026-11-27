// DTOs de contratos-api.md rev. 1.3 — Módulo 3 (EVT-*) y Módulo 4
// (REV-DECIDE/CORRECT). `type` y `reason` se mantienen como string: el
// catálogo de tipos de evento e incidente NO está cerrado (línea 1432:
// "possible_robbery o possible_multiple_robbery para difusión alta, otras
// señales por acordar") y los motivos de descarte web tampoco (línea 3816:
// "sus etiquetas de ejemplo no son un catálogo confirmado"). Un valor
// desconocido se muestra de forma neutral, nunca se reinterpreta.

import type { Severity, ReviewStatus } from '@/shared/eventCatalog'

export type { Severity, ReviewStatus }
export type EvidenceStatus = 'available' | 'unavailable' | 'processing'

export type CameraRef = {
  id: string
  name: string
  zone: string
}

export type BusinessRef = {
  id: string
  name: string
}

export type EventSummary = {
  id: string
  type: string
  severity: Severity
  review_status: ReviewStatus
  occurred_at: string
  version: number
  camera: CameraRef
  business: BusinessRef
}

export type EventPage = {
  items: EventSummary[]
  next_cursor: string | null
  // Ausente si la petición no mandó `include_summary=true` (EVT-LIST).
  summary?: { pending_count: number; scope: 'same_filters' }
}

export type GeoPoint = { latitude: number; longitude: number }

export type EventDetail = {
  id: string
  business_id: string
  camera: CameraRef
  occurred_at: string
  type: string
  severity: Severity
  review_status: ReviewStatus
  version: number
  evidence: {
    id: string
    media_type: string
    duration_ms: number | null
    status: EvidenceStatus
  } | null
  decision: Decision | null
  received_at: string
  business: {
    id: string
    name: string
    point: GeoPoint | null
    address_label: string | null
  }
}

export type Decision = {
  id: string
  outcome: 'confirmed' | 'dismissed'
  actor_id: string
  actor_name: string
  reason: string | null
  decided_at: string
  observation: string | null
}

export type ActivityEntry = {
  kind: string
  occurred_at: string
  actor_name: string | null
  observation: string | null
  // Solo en `decision_recorded` (EVT-GET): qué se decidió y con qué motivo.
  outcome?: 'confirmed' | 'dismissed' | null
  reason?: string | null
}

export type EventDetailResponse = {
  event: EventDetail
  activity: ActivityEntry[]
}

export type EvidenceAccess = {
  evidence_id: string
  media_url: string
  expires_at: string | null
  media_type: string
  duration_ms: number | null
  /**
   * Qué URL es `media_url`: la transformada a H.264 o la guardada. "h264" no
   * garantiza que Cloudinary ya la tenga lista. Opcional: un backend sin
   * `codec` no lo envía. El reproductor no depende de este campo.
   */
  delivery?: 'original' | 'h264'
}

/** Incidencia y versión que el operador tenía a la vista al pedir la decisión. */
export type DecisionTarget = { eventId: string; version: number }

export type DecisionResult = {
  event_id: string
  review_status: ReviewStatus
  version: number
  decision: Decision
  delivery_status: 'pending'
}

export type DeliveryStatus = {
  event_id: string
  revision: number
  pending: number
  accepted: number
  delivered: number | null
  failed: number
  has_acknowledgment: boolean
  can_retry: boolean
}

export function isEventPage(value: unknown): value is EventPage {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return Array.isArray(v.items) && 'next_cursor' in v
}

export function isDecisionResult(value: unknown): value is DecisionResult {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.event_id === 'string' &&
    typeof v.review_status === 'string' &&
    typeof v.version === 'number' &&
    typeof v.decision === 'object' &&
    v.decision !== null
  )
}

export function isEventDetailResponse(
  value: unknown,
): value is EventDetailResponse {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  if (typeof v.event !== 'object' || v.event === null) return false
  const event = v.event as Record<string, unknown>
  // `id` identifica la incidencia en pantalla y `version` es la que se envía
  // al decidir: sin ellas el detalle no es utilizable.
  return (
    typeof event.id === 'string' &&
    typeof event.version === 'number' &&
    Array.isArray(v.activity)
  )
}
