import { apiRequest } from '@/shared/api/httpClient'
import { isNoticePage, type NoticePage } from './types'

// NTF-LIST (contratos-api.md rev. 1.3, línea 4047). kind="authority": los
// avisos que le llegaron a esta cuenta como autoridad. NTF-ACK/
// SUBSCRIBE/UNSUBSCRIBE no están wireados: Figma (556:2099) no muestra un
// control de "Entendido" en este panel y la suscripción push real exige
// un service worker/VAPID fuera del alcance de este incremento.
export async function listAuthorityNotices(
  signal?: AbortSignal,
): Promise<NoticePage> {
  const data = await apiRequest<unknown>('/api/v1/me/notices?kind=authority', {
    signal,
  })
  if (!isNoticePage(data)) {
    throw new Error('Respuesta de NTF-LIST no coincide con el contrato.')
  }
  return data
}
