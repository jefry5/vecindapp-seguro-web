import { apiRequest } from '@/shared/api/httpClient'
import { isAccount, type Account } from '@/shared/api/types'

// Operaciones de contratos-api.md rev. 1.3 — Módulo 1 (líneas 1908-2650):
// AUTH-INVITE, AUTH-REGISTER-AUTHORITY-WEB, AUTH-VERIFY, AUTH-RESEND,
// AUTH-LOGIN, AUTH-RECOVER. Todas "propuesta técnica"; no se afirma
// integración real sin backend disponible (skill integrar-contrato-api).

export async function validateInvitation(
  invitationCode: string,
): Promise<{ invitationToken: string }> {
  const data = await apiRequest<{ invitation_token: string; status: string }>(
    '/api/v1/invitations/validate',
    { method: 'POST', body: { invitation_code: invitationCode } },
  )
  return { invitationToken: data.invitation_token }
}

export type RegisterAuthorityWebPayload = {
  invitationToken: string
  name: string
  email: string
  phone?: string
  dni?: string
  password: string
}

export async function registerAuthorityWeb(
  payload: RegisterAuthorityWebPayload,
): Promise<{ challengeId: string }> {
  const data = await apiRequest<{
    challenge_id: string
    status: string
    next_action: string
  }>('/api/v1/web/accounts/authority', {
    method: 'POST',
    body: {
      invitation_token: payload.invitationToken,
      name: payload.name,
      email: payload.email,
      phone: payload.phone,
      dni: payload.dni,
      password: payload.password,
    },
  })
  return { challengeId: data.challenge_id }
}

export async function verifyEmail(
  challengeId: string,
  code: string,
): Promise<{ account: Account }> {
  const data = await apiRequest<{ account: unknown; session: unknown }>(
    '/api/v1/access/verify',
    { method: 'POST', body: { challenge_id: challengeId, code } },
  )
  if (!isAccount(data.account)) {
    throw new Error('Respuesta de AUTH-VERIFY no coincide con el contrato.')
  }
  return { account: data.account }
}

export async function resendCode(
  challengeId: string,
): Promise<{ challengeId: string; retryAfterSeconds: number }> {
  const data = await apiRequest<{
    challenge_id: string
    retry_after_seconds: number
  }>('/api/v1/access/challenges/resend', {
    method: 'POST',
    body: { challenge_id: challengeId },
  })
  return {
    challengeId: data.challenge_id,
    retryAfterSeconds: data.retry_after_seconds,
  }
}

export async function login(
  email: string,
  password: string,
  remember?: boolean,
): Promise<{ account: Account }> {
  const data = await apiRequest<{ account: unknown; session: unknown }>(
    '/api/v1/access/sessions',
    { method: 'POST', body: { email, password, remember: remember ?? false } },
  )
  if (!isAccount(data.account)) {
    throw new Error('Respuesta de AUTH-LOGIN no coincide con el contrato.')
  }
  return { account: data.account }
}

export async function recoverPassword(email: string): Promise<void> {
  await apiRequest<{ status: string }>('/api/v1/access/recovery', {
    method: 'POST',
    body: { email },
  })
}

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
