import type { CorrectionIntent } from './correctionIntents'
import { apiRequest, createIdempotencyKey } from '@/shared/api/httpClient'
import type { DecisionIntent } from './decisionIntents'
import {
  isDecisionResult,
  isEventDetailResponse,
  isEventPage,
  type DecisionResult,
  type DeliveryStatus,
  type EventDetailResponse,
  type EventPage,
  type EvidenceAccess,
} from './types'

// Operaciones de contratos-api.md rev. 1.3 — Módulo 3 y 4 (líneas
// 3477-4045, 4495-4494): EVT-LIST, EVT-GET, EVT-EVIDENCE, REV-DECIDE,
// NTF-STATUS, NTF-RETRY.

export type ListEventsFilter = {
  reviewStatus?: 'pending' | 'confirmed' | 'dismissed'
  q?: string
  cursor?: string
}

export async function listEvents(
  filter: ListEventsFilter = {},
  signal?: AbortSignal,
): Promise<EventPage> {
  const params = new URLSearchParams()
  if (filter.reviewStatus) params.set('review_status', filter.reviewStatus)
  if (filter.q) params.set('q', filter.q)
  if (filter.cursor) params.set('cursor', filter.cursor)
  // Sin esto, `summary` (pendientes del ámbito bajo estos mismos filtros) no
  // viaja en la respuesta: el servicio solo lo calcula si se pide explícito.
  params.set('include_summary', 'true')
  const query = params.toString()
  const data = await apiRequest<unknown>(
    `/api/v1/events${query ? `?${query}` : ''}`,
    { signal },
  )
  if (!isEventPage(data)) {
    throw new Error('Respuesta de EVT-LIST no coincide con el contrato.')
  }
  return data
}

export async function getEvent(
  eventId: string,
  signal?: AbortSignal,
): Promise<EventDetailResponse> {
  const data = await apiRequest<unknown>(
    `/api/v1/events/${encodeURIComponent(eventId)}`,
    { signal },
  )
  if (!isEventDetailResponse(data)) {
    throw new Error('Respuesta de EVT-GET no coincide con el contrato.')
  }
  return data
}

// Los clips del modelo usan un códec que Chrome no reproduce: se pide a FastAPI
// la entrega en H.264. `media_url` se usa tal cual llega; React nunca construye
// URLs de Cloudinary.
export async function getEvidenceAccess(
  eventId: string,
  evidenceId: string,
  signal?: AbortSignal,
): Promise<EvidenceAccess> {
  const params = new URLSearchParams({ codec: 'h264' })
  return apiRequest<EvidenceAccess>(
    `/api/v1/events/${encodeURIComponent(eventId)}/evidence/${encodeURIComponent(evidenceId)}/access?${params.toString()}`,
    { signal },
  )
}

export async function decide(intent: DecisionIntent): Promise<DecisionResult> {
  const data = await apiRequest<unknown>(
    `/api/v1/events/${encodeURIComponent(intent.eventId)}/decisions`,
    {
      method: 'POST',
      idempotencyKey: intent.idempotencyKey,
      body: {
        outcome: intent.outcome,
        expected_version: intent.expectedVersion,
        reason: intent.reason,
        observation: intent.observation,
      },
    },
  )
  if (!isDecisionResult(data) || data.event_id !== intent.eventId) {
    throw new Error('Respuesta de REV-DECIDE no coincide con el contrato.')
  }
  return data
}

export async function getDeliveryStatus(
  eventId: string,
  signal?: AbortSignal,
): Promise<DeliveryStatus> {
  return apiRequest<DeliveryStatus>(
    `/api/v1/events/${encodeURIComponent(eventId)}/deliveries`,
    { signal },
  )
}

export async function retryDelivery(
  eventId: string,
  revision: number,
): Promise<{ status: 'queued' }> {
  return apiRequest<{ status: 'queued' }>(
    `/api/v1/events/${encodeURIComponent(eventId)}/deliveries/retry`,
    {
      method: 'POST',
      idempotencyKey: createIdempotencyKey(),
      body: { revision },
    },
  )
}

export async function correctDecision(intent: CorrectionIntent): Promise<void> {
  const data = await apiRequest<unknown>(
    `/api/v1/events/${encodeURIComponent(intent.eventId)}/corrections`,
    {
      method: 'POST',
      idempotencyKey: intent.idempotencyKey,
      body: {
        target_status: intent.targetStatus,
        reason: intent.reason,
        expected_version: intent.expectedVersion,
      },
    },
  )
  if (typeof data !== 'object' || data === null)
    throw new Error('Respuesta de correcci?n inv?lida.')
  const result = data as Record<string, unknown>
  if (
    result.event_id !== intent.eventId ||
    result.review_status !== 'pending' ||
    result.version !== intent.expectedVersion + 1
  ) {
    throw new Error('Respuesta de correcci?n inv?lida.')
  }
}
