import { apiRequest } from '@/shared/api/httpClient'
import {
  isAckResult,
  isNotice,
  isNoticePage,
  type AckResult,
  type Notice,
  type NoticePage,
} from './types'

export type ListOptions = {
  cursor?: string
  limit?: number
  unread?: boolean
  signal?: AbortSignal
}

export async function listAuthorityNotices(
  options: ListOptions = {},
): Promise<NoticePage> {
  const query = new URLSearchParams({ kind: 'authority' })
  if (options.cursor !== undefined) query.set('cursor', options.cursor)
  if (options.limit !== undefined) query.set('limit', String(options.limit))
  if (options.unread !== undefined) query.set('unread', String(options.unread))
  const data = await apiRequest<unknown>(`/api/v1/me/notices?${query}`, {
    signal: options.signal,
  })
  if (!isNoticePage(data)) throw new Error('Respuesta de avisos no válida.')
  return data
}

export async function getAuthorityNotice(
  eventId: string,
  signal?: AbortSignal,
): Promise<Notice> {
  const data = await apiRequest<unknown>(
    `/api/v1/me/notices/${encodeURIComponent(eventId)}`,
    { signal },
  )
  if (
    typeof data !== 'object' ||
    data === null ||
    !('kind' in data) ||
    data.kind !== 'authority' ||
    !('notice' in data) ||
    !isNotice(data.notice)
  )
    throw new Error('Detalle de aviso no válido.')
  return data.notice
}

export async function acknowledgeNotice(
  eventId: string,
  signal?: AbortSignal,
): Promise<AckResult> {
  const data = await apiRequest<unknown>(
    `/api/v1/me/notices/${encodeURIComponent(eventId)}/acknowledgment`,
    { method: 'PUT', signal },
  )
  if (!isAckResult(data) || data.event_id !== eventId)
    throw new Error('Respuesta de lectura no válida.')
  return data
}
