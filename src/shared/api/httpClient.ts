// Cliente HTTP mínimo para contratos-api.md rev. 1.3. Usado por
// src/features/acceso y src/features/centro-operativo — primera
// integración real del repositorio (antes no existía cliente HTTP, ver
// skill integrar-contrato-api).
//
import {
  isPersistentSessionEvent,
  loadStoredSession,
  readPersistentSession,
  removeTemporarySession,
  removeStoredSession,
  setRecoveryPolicy,
  storeSession,
  type SessionKind,
} from './sessionStorage'

// La copia temporal de la pestaña prevalece sobre la persistente compartida.
const initial = loadStoredSession()
const restored = initial.session
let sessionToken: string | null = restored?.token ?? null
let sessionKind: SessionKind | null = restored?.kind ?? null
let revision = 0
let persistenceUnavailable = initial.failed
let canReconcilePersistent = restored?.kind === 'local'
let sessionNotice: string | undefined = initial.changed
  ? 'La sesión compartida cambió o se cerró en otra pestaña. Vuelve a iniciar sesión.'
  : undefined
let pendingPersistentRemoval: string | null = null
const listeners = new Set<() => void>()

function notifySessionChange(): void {
  revision += 1
  listeners.forEach((listener) => listener())
}

export function subscribeSession(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getSessionRevision(): number {
  return revision
}
export function isPersistenceUnavailable(): boolean {
  return persistenceUnavailable
}
export function getSessionNotice(): string | undefined {
  return sessionNotice
}

/** Mantiene la sesión previa hasta que el servidor confirme la nueva. */
export function startSessionReplacement(): (
  token: string,
  remember?: boolean,
) => boolean {
  const expectedRevision = revision
  const previousPersistent = readPersistentSession()
  return (token, remember = false) => {
    if (revision !== expectedRevision) return false
    setSessionToken(token, remember, previousPersistent)
    return true
  }
}

export function setSessionToken(
  token: string,
  remember = false,
  previousPersistent = readPersistentSession(),
): void {
  const kind = remember ? 'local' : 'session'
  const blocked = setRecoveryPolicy('blocked')
  const temporaryRemoved = removeTemporarySession()
  const currentPersistent = readPersistentSession()
  const unchanged =
    previousPersistent !== undefined &&
    currentPersistent !== undefined &&
    previousPersistent === currentPersistent
  let pendingRemoved = false
  let pendingClean = true
  if (pendingPersistentRemoval && currentPersistent !== undefined) {
    if (currentPersistent === pendingPersistentRemoval) {
      pendingClean = removeStoredSession(pendingPersistentRemoval, 'local')
      pendingRemoved = pendingClean
    }
    if (pendingClean) pendingPersistentRemoval = null
  } else if (pendingPersistentRemoval) {
    pendingClean = false
  }
  const ownsPersistent =
    !previousPersistent ||
    pendingRemoved ||
    (sessionKind === 'local' && previousPersistent === sessionToken)
  let persistentClean = unchanged && pendingClean
  if (kind === 'session' && unchanged && previousPersistent && ownsPersistent) {
    persistentClean = removeStoredSession(previousPersistent, 'local')
    if (!persistentClean) pendingPersistentRemoval = previousPersistent
  }
  // Un acceso persistente confirmado sustituye la sesión compartida, incluso
  // si esta pestaña no la usaba. No pisa cambios detectados durante el login.
  // La copia por pestaña permite detectar sustituciones incluso si F5 ocurre
  // antes de recibir el evento de almacenamiento de otra pestaña.
  const bindingWritten = blocked && storeSession(token, 'session')
  const written =
    bindingWritten &&
    (kind === 'session' || (unchanged && storeSession(token, 'local')))
  const policyWritten = written && setRecoveryPolicy(kind)
  sessionToken = token
  sessionKind = kind
  canReconcilePersistent = kind === 'local' && written
  persistenceUnavailable =
    !blocked ||
    !temporaryRemoved ||
    !persistentClean ||
    !bindingWritten ||
    !written ||
    !policyWritten
  sessionNotice = undefined
  notifySessionChange()
}

/** Limpia únicamente la sesión activa, sin borrar sesiones de otras pestañas. */
export function clearSessionToken(): boolean {
  const blocked = setRecoveryPolicy('blocked')
  const token = sessionToken
  const kind = sessionKind
  const removed =
    !sessionToken ||
    !sessionKind ||
    removeStoredSession(sessionToken, sessionKind)
  const bindingRemoved =
    !token || kind !== 'local' || removeStoredSession(token, 'session')
  if (!removed && sessionKind === 'local' && sessionToken) {
    pendingPersistentRemoval = sessionToken
  }
  sessionToken = null
  sessionKind = null
  canReconcilePersistent = false
  persistenceUnavailable =
    persistenceUnavailable || !removed || !bindingRemoved || !blocked
  sessionNotice = undefined
  notifySessionChange()
  return !persistenceUnavailable
}

export function clearSessionIfCurrent(expectedRevision: number): boolean {
  reconcilePersistentSession()
  return revision !== expectedRevision || clearSessionToken()
}

export function hasSessionToken(): boolean {
  return sessionToken !== null
}

function reconcilePersistentSession(): void {
  if (sessionKind !== 'local' || !canReconcilePersistent) return
  // Consulta también antes de procesar una respuesta tardía: el evento de
  // otra pestaña puede estar aún pendiente de entrega.
  const next = readPersistentSession()
  if (next === undefined || next === sessionToken) return
  // No sabemos si el nuevo token pertenece a la misma autoridad. Exigir
  // autenticación explícita evita mostrar una cuenta distinta en esta pestaña.
  const blocked = setRecoveryPolicy('blocked')
  const bindingRemoved =
    !sessionToken || removeStoredSession(sessionToken, 'session')
  sessionToken = null
  sessionKind = null
  canReconcilePersistent = false
  persistenceUnavailable = persistenceUnavailable || !blocked || !bindingRemoved
  sessionNotice =
    'La sesión compartida cambió o se cerró en otra pestaña. Vuelve a iniciar sesión.'
  notifySessionChange()
}

window.addEventListener('storage', (event) => {
  if (isPersistentSessionEvent(event)) reconcilePersistentSession()
})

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
  anonymous?: boolean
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
  // `path` se concatena a VITE_API_BASE_URL: una ruta que no empiece por
  // una sola "/" (p. ej. "@otro.dominio/…" o "//otro.dominio") podría
  // apuntar a otro host y llevarse el token.
  if (!path.startsWith('/') || path.startsWith('//')) {
    throw new Error('Ruta de API no válida.')
  }
  // Se captura el token enviado para no borrar uno más reciente si esta
  // respuesta 401 llega tarde (p. ej. tras un nuevo login).
  const requestToken = options.anonymous ? null : sessionToken
  let response: Response
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      method: options.method ?? 'GET',
      // Sin cookies: la sesión viaja solo en la cabecera Authorization.
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(requestToken ? { Authorization: `Bearer ${requestToken}` } : {}),
        ...(options.idempotencyKey
          ? { 'Idempotency-Key': options.idempotencyKey }
          : {}),
      },
      body:
        options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    })
  } catch (cause) {
    if (options.signal?.aborted) {
      throw new DOMException('Solicitud cancelada', 'AbortError')
    }
    if (cause instanceof DOMException && cause.name === 'AbortError') {
      throw cause
    }
    throw new NetworkError('No se pudo conectar con el servidor.')
  }

  // Un proveedor puede devolver una respuesta aunque haya ignorado abort().
  // No permitir que esa respuesta invalide la sesión ni llegue al consumidor.
  if (options.signal?.aborted) {
    throw new DOMException('Solicitud cancelada', 'AbortError')
  }

  if (response.status === 204) {
    return undefined as T
  }

  // 401 con token = sesión vencida o revocada: se olvida aquí y cada
  // pantalla redirige con `onSessionExpired`. Sin token (p. ej. AUTH-LOGIN
  // con credenciales incorrectas) no hay nada que borrar. Un 403 no toca
  // la sesión: es falta de permiso, no de autenticación.
  if (response.status === 401 && requestToken !== null) {
    reconcilePersistentSession()
  }
  if (
    response.status === 401 &&
    requestToken !== null &&
    sessionToken === requestToken
  ) {
    clearSessionToken()
  }

  const data: unknown = await response.json().catch(() => null)
  if (options.signal?.aborted) {
    throw new DOMException('Solicitud cancelada', 'AbortError')
  }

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
