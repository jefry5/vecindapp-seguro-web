import type { ReviewStatus, Severity } from '@/shared/eventCatalog'

export type Notice = {
  event_id: string
  kind: 'authority'
  revision: number
  type: string
  severity: Severity
  review_status: ReviewStatus
  occurred_at: string
  updated_at: string
  business: { id: string; name: string }
  acknowledged_at: string | null
}

export type NoticePage = {
  items: Notice[]
  next_cursor: string | null
  kind: 'authority'
}
export type AckResult = { event_id: string; acknowledged_at: string }

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const date = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  Number.isFinite(Date.parse(value))

export function isNotice(value: unknown): value is Notice {
  if (!record(value) || !record(value.business)) return false
  return (
    typeof value.event_id === 'string' &&
    value.kind === 'authority' &&
    Number.isInteger(value.revision) &&
    typeof value.type === 'string' &&
    (value.severity === 'high' ||
      value.severity === 'medium' ||
      value.severity === 'low') &&
    (value.review_status === 'pending' ||
      value.review_status === 'confirmed' ||
      value.review_status === 'dismissed') &&
    date(value.occurred_at) &&
    date(value.updated_at) &&
    typeof value.business.id === 'string' &&
    typeof value.business.name === 'string' &&
    (value.acknowledged_at === null || date(value.acknowledged_at))
  )
}

export function isNoticePage(value: unknown): value is NoticePage {
  return (
    record(value) &&
    value.kind === 'authority' &&
    Array.isArray(value.items) &&
    value.items.every(isNotice) &&
    (value.next_cursor === null ||
      (typeof value.next_cursor === 'string' && value.next_cursor.length > 0))
  )
}

export function isAckResult(value: unknown): value is AckResult {
  return (
    record(value) &&
    typeof value.event_id === 'string' &&
    date(value.acknowledged_at)
  )
}
