import { apiRequest } from './httpClient'
import { isAccount, type Account } from './types'

// AUTH-ME / AUTH-LOGOUT (contratos-api.md rev. 1.3, líneas 2326, 2490).
// Compartido: acceso (tras login/verify) y centro-operativo (confirma
// sesión al entrar directo a /centro y cierra sesión desde la cabecera)
// los necesitan por igual — un módulo no debe importar de otro
// (docs/estructura.md).

export async function getCurrentAccount(
  signal?: AbortSignal,
): Promise<{ account: Account }> {
  const data = await apiRequest<{ account: unknown; preferences: unknown }>(
    '/api/v1/me',
    { signal },
  )
  if (!isAccount(data.account)) {
    throw new Error('Respuesta de AUTH-ME no coincide con el contrato.')
  }
  return { account: data.account }
}

export async function logout(): Promise<void> {
  await apiRequest<void>('/api/v1/access/sessions/current', {
    method: 'DELETE',
  })
}
