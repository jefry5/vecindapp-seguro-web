import {
  apiRequest,
  clearSessionIfCurrent,
  getSessionRevision,
} from './httpClient'
import {
  isAccount,
  isPreferences,
  type Account,
  type Preferences,
} from './types'

// AUTH-ME / AUTH-LOGOUT / AUTH-PREFS (contratos-api.md rev. 1.3, líneas
// 2326, 2490, 2565). Compartido: acceso (tras login/verify),
// centro-operativo (confirma sesión al entrar directo a /centro y cierra
// sesión desde la cabecera) y cuenta (preferencias) lo necesitan por
// igual — un módulo no debe importar de otro (docs/estructura.md).

export async function getCurrentAccount(
  signal?: AbortSignal,
): Promise<{ account: Account; preferences: Preferences }> {
  const data = await apiRequest<{ account: unknown; preferences: unknown }>(
    '/api/v1/me',
    { signal },
  )
  if (!isAccount(data.account)) {
    throw new Error('Respuesta de AUTH-ME no coincide con el contrato.')
  }
  if (!isPreferences(data.preferences)) {
    throw new Error('Respuesta de AUTH-ME no coincide con el contrato.')
  }
  return { account: data.account, preferences: data.preferences }
}

export async function updatePreferences(
  preferences: Preferences,
  signal?: AbortSignal,
): Promise<Preferences> {
  const data = await apiRequest<{ preferences: unknown }>(
    '/api/v1/me/preferences',
    { method: 'PUT', body: preferences, signal },
  )
  if (!isPreferences(data.preferences)) {
    throw new Error('Respuesta de AUTH-PREFS no coincide con el contrato.')
  }
  return data.preferences
}

/**
 * AUTH-LOGOUT revoca la sesión en el servidor. El token local se olvida
 * siempre, aunque la revocación falle (red, 401): en ese caso la sesión
 * del servidor vence sola al terminar su TTL.
 */
export async function logout(): Promise<void> {
  const sessionRevision = getSessionRevision()
  let failed = false
  try {
    await apiRequest<void>('/api/v1/access/sessions/current', {
      method: 'DELETE',
    })
  } catch {
    failed = true
  }
  const removed = clearSessionIfCurrent(sessionRevision)
  if (failed || !removed) {
    throw new Error('No se pudo confirmar el cierre de sesión.')
  }
}
