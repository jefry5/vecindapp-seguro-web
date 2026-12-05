import { createIdempotencyKey } from '@/shared/api/httpClient'
import type { EventDetail } from './types'

export type CorrectionIntent = {
  eventId: string
  expectedVersion: number
  sessionRevision: number
  reason: string
  targetStatus: 'pending'
  idempotencyKey: string
}

export function correctionReasonLength(value: string): number {
  return Array.from(value.trim()).length
}

export function canCorrect(event: EventDetail): boolean {
  return (
    event.review_status === 'confirmed' || event.review_status === 'dismissed'
  )
}

export function createCorrectionIntent(
  event: EventDetail,
  reason: string,
  sessionRevision: number,
): CorrectionIntent {
  const normalized = reason.trim()
  const length = correctionReasonLength(reason)
  if (!canCorrect(event) || length < 1 || length > 1000) {
    throw new Error('La corrección no es válida.')
  }
  return {
    eventId: event.id,
    expectedVersion: event.version,
    sessionRevision,
    reason: normalized,
    targetStatus: 'pending',
    idempotencyKey: createIdempotencyKey(),
  }
}
