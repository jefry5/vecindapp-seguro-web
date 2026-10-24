// Cliente HTTP mínimo para contratos-api.md rev. 1.3. Usado por
// src/features/acceso y src/features/centro-operativo — primera
// integración real del repositorio (antes no existía cliente HTTP, ver
// skill integrar-contrato-api).
//
// Formato de sesión (cookie vs. credencial opaca) sigue pendiente de
// ratificar entre ME-17/ME-68 (contratos-api.md, AUTH-LOGIN). Se asume
// cookie HttpOnly/Secure gestionada por el navegador (`credentials:
// "include"`); no se guarda ningún token en localStorage/sessionStorage.

export type ApiErrorDetail = {
  field?: string
  code: string
}

export type ApiErrorBody = {
  code: string
  message: string
  request_id?: string
  details?: ApiErrorDetail[]
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly requestId?: string
  readonly details?: ApiErrorDetail[]

  constructor(status: number, body: ApiErrorBody) {
    super(body.message)
    this.status = status
    this.code = body.code
    this.requestId = body.request_id
    this.details = body.details
  }
}

export class NetworkError extends Error {}

function isErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Record<string, unknown>).code === 'string' &&
    typeof (value as Record<string, unknown>).message === 'string'
  )
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
  /** Requerido por los comandos que contratos-api.md marca con Idempotency-Key R. */
  idempotencyKey?: string
}

function baseUrl(): string {
  const value = import.meta.env.VITE_API_BASE_URL
  if (!value) {
    throw new Error(
      'VITE_API_BASE_URL no está configurada. Copia .env.example a .env.local.',
    )
  }
  return value
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      method: options.method ?? 'GET',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(options.idempotencyKey
          ? { 'Idempotency-Key': options.idempotencyKey }
          : {}),
      },
      body:
        options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    })
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') {
      throw cause
    }
    throw new NetworkError('No se pudo conectar con el servidor.')
  }

  if (response.status === 204) {
    return undefined as T
  }

  const data: unknown = await response.json().catch(() => null)

  if (!response.ok) {
    if (isErrorBody(data)) {
      throw new ApiError(response.status, data)
    }
    throw new ApiError(response.status, {
      code: 'UNKNOWN_ERROR',
      message: 'Error inesperado del servidor.',
    })
  }

  return data as T
}

/** Clave de idempotencia por correlación; no usar Math.random (no criptográfico, pero suficiente para I3/I4 locales). */
export function createIdempotencyKey(): string {
  return crypto.randomUUID()
}

/**
 * Mensaje uniforme para errores de red/API — una sola fuente para que un
 * mismo código de estado no muestre un copy distinto según qué pantalla lo
 * capturó. `overrides` permite un mensaje específico para un status dado
 * (p. ej. 422 con el motivo exacto del campo).
 */
export function describeApiError(
  error: unknown,
  overrides?: Partial<Record<number, string>>,
): string {
  if (error instanceof ApiError) {
    if (overrides?.[error.status]) return overrides[error.status]!
    if (error.status === 401)
      return 'Tu sesión expiró. Vuelve a iniciar sesión.'
    if (error.status === 403) return 'No tienes permiso para esta acción.'
    if (error.status === 404) return 'El recurso no está disponible.'
    if (error.status === 409) return 'El recurso tiene un conflicto de versión.'
    if (error.status === 429)
      return 'Demasiados intentos. Intenta de nuevo en unos minutos.'
    if (error.status === 503)
      return 'El servicio no está disponible en este momento.'
    return error.message
  }
  if (error instanceof NetworkError)
    return 'No se pudo conectar con el servidor.'
  return 'Ocurrió un error inesperado.'
}
