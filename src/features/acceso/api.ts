import { apiRequest, startSessionReplacement } from '@/shared/api/httpClient'
import { isAccount, type Account } from '@/shared/api/types'

// Módulo 1 (acceso) contra la API FastAPI real: AUTH-INVITE
// (`/invitations/validate`), AUTH-REGISTER-AUTHORITY (`/accounts/authority`)
// y AUTH-LOGIN (`/access/sessions`). El registro web con verificación por
// correo (AUTH-REGISTER-AUTHORITY-WEB, AUTH-VERIFY, AUTH-RESEND) no existe
// en el backend todavía: no hay cliente para él. AUTH-RECOVER tampoco existe.

export async function validateInvitation(
  invitationCode: string,
): Promise<{ invitationToken: string }> {
  const data = await apiRequest<{ invitation_token: unknown; status: unknown }>(
    '/api/v1/invitations/validate',
    {
      method: 'POST',
      body: { invitation_code: invitationCode },
      anonymous: true,
    },
  )
  if (
    typeof data.invitation_token !== 'string' ||
    data.invitation_token === ''
  ) {
    throw new Error('Respuesta de AUTH-INVITE no coincide con el contrato.')
  }
  return { invitationToken: data.invitation_token }
}

export type RegisterAuthorityPayload = {
  /** Prueba firmada devuelta por validateInvitation (vale 30 min). */
  invitationToken: string
  name: string
  email: string
  /** Obligatorio en RegisterAuthorityIn (1-32 caracteres). */
  phone: string
  /** Opcional en el backend; se valida (8 dígitos) pero no se guarda. */
  dni?: string
  password: string
}

/**
 * AUTH-REGISTER-AUTHORITY: crea la cuenta con el rol y el ámbito de la
 * invitación (los decide el servidor) y abre su sesión. El token queda en
 * el cliente HTTP, igual que tras login(); la pantalla solo recibe la cuenta.
 */
export async function registerAuthority(
  payload: RegisterAuthorityPayload,
): Promise<{ account: Account }> {
  const installSession = startSessionReplacement()
  // Solo los campos de RegisterAuthorityIn: el backend rechaza el resto (422).
  const data = await apiRequest<{
    account: unknown
    session: unknown
    next_action: unknown
  }>('/api/v1/accounts/authority', {
    method: 'POST',
    anonymous: true,
    body: {
      invitation_token: payload.invitationToken,
      name: payload.name,
      email: payload.email,
      phone: payload.phone,
      password: payload.password,
      ...(payload.dni ? { dni: payload.dni } : {}),
    },
  })
  if (
    !isAccount(data.account) ||
    typeof data.session !== 'string' ||
    data.session === '' ||
    (data.next_action !== 'home' && data.next_action !== 'configure_business')
  ) {
    throw new Error(
      'Respuesta de AUTH-REGISTER-AUTHORITY no coincide con el contrato.',
    )
  }
  if (!installSession(data.session, false)) {
    throw new Error(
      'La sesión cambió durante el registro. Inicia sesión nuevamente.',
    )
  }
  return { account: data.account }
}

export async function login(
  email: string,
  password: string,
  remember?: boolean,
): Promise<{ account: Account }> {
  // El intento es anónimo y no destruye una sesión válida si falla.
  const installSession = startSessionReplacement()
  const data = await apiRequest<{ account: unknown; session: unknown }>(
    '/api/v1/access/sessions',
    {
      method: 'POST',
      body: { email, password, remember: remember ?? false },
      anonymous: true,
    },
  )
  if (!isAccount(data.account)) {
    throw new Error('Respuesta de AUTH-LOGIN no coincide con el contrato.')
  }
  if (typeof data.session !== 'string' || data.session === '') {
    throw new Error('Respuesta de AUTH-LOGIN no coincide con el contrato.')
  }
  // El token se queda en el cliente HTTP; la pantalla solo recibe la cuenta.
  if (!installSession(data.session, remember ?? false)) {
    throw new Error('La sesión cambió durante el acceso. Intenta nuevamente.')
  }
  return { account: data.account }
}

export async function recoverPassword(email: string): Promise<void> {
  await apiRequest<{ status: string }>('/api/v1/access/recovery', {
    method: 'POST',
    body: { email },
  })
}

// AUTH-ME / AUTH-LOGOUT viven en src/shared/api/session.ts: los necesita
// también centro-operativo y un módulo no debe importar de otro.
