import type { ReviewStatus, Severity } from '@/shared/eventCatalog'

// NTF-LIST (contratos-api.md rev. 1.3, línea 4047). El ejemplo del
// contrato solo muestra el discriminador kind=nearby; own/authority no
// tiene un ejemplo de OwnAuthorityNotice propio, así que se asume el mismo
// conjunto de campos salvo distance_m (ajeno a own/authority).
export type Notice = {
  event_id: string
  revision: number
  review_status: ReviewStatus
  activity_status: 'active' | 'expired'
  severity: Severity
  distance_m: number | null
  occurred_at: string
  updated_at: string
  acknowledged_at: string | null
  type: string
}

export type NoticePage = {
  items: Notice[]
  next_cursor: string | null
  kind: 'own' | 'nearby' | 'authority'
}

export function isNoticePage(value: unknown): value is NoticePage {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return Array.isArray(v.items)
}
