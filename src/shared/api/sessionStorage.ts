const KEY = 'vecindapp.session'
// No contiene tokens ni datos de cuenta; restringe la recuperación en esta pestaña.
const POLICY = 'vecindapp.session.policy'
export type SessionKind = 'session' | 'local'
type Policy = SessionKind | 'blocked'

function storage(kind: SessionKind): Storage {
  return kind === 'session' ? window.sessionStorage : window.localStorage
}

export function loadStoredSession(): {
  session: { token: string; kind: SessionKind } | null
  failed: boolean
  changed?: boolean
} {
  try {
    const policy = window.sessionStorage.getItem(POLICY)
    if (policy === 'blocked') return { session: null, failed: false }
    const temporary = window.sessionStorage.getItem(KEY)
    if (policy !== 'local' && temporary)
      return { session: { token: temporary, kind: 'session' }, failed: false }
    if (policy === 'session') return { session: null, failed: false }
    const persistent = window.localStorage.getItem(KEY)
    if (policy === 'local' && (!temporary || temporary !== persistent)) {
      window.sessionStorage.setItem(POLICY, 'blocked')
      window.sessionStorage.removeItem(KEY)
      return { session: null, failed: false, changed: true }
    }
    // Una pestaña nueva vincula la copia compartida antes de mostrar datos.
    if (!policy && persistent) {
      window.sessionStorage.setItem(KEY, persistent)
      window.sessionStorage.setItem(POLICY, 'local')
    }
    return {
      session: persistent ? { token: persistent, kind: 'local' } : null,
      failed: false,
    }
  } catch {
    // No se puede comprobar la política: no recuperar otra cuenta por defecto.
    return { session: null, failed: true }
  }
}

export function readStoredSession(): {
  token: string
  kind: SessionKind
} | null {
  return loadStoredSession().session
}

export function setRecoveryPolicy(policy: Policy): boolean {
  try {
    window.sessionStorage.setItem(POLICY, policy)
    return true
  } catch {
    return false
  }
}

export function storeSession(token: string, kind: SessionKind): boolean {
  try {
    storage(kind).setItem(KEY, token)
    return true
  } catch {
    return false
  }
}

// undefined significa que no fue posible consultar el almacenamiento.
export function readPersistentSession(): string | null | undefined {
  try {
    return window.localStorage.getItem(KEY)
  } catch {
    return undefined
  }
}

export function removeStoredSession(token: string, kind: SessionKind): boolean {
  try {
    const target = storage(kind)
    if (target.getItem(KEY) === token) target.removeItem(KEY)
    return true
  } catch {
    return false
  }
}

export function removeTemporarySession(): boolean {
  try {
    window.sessionStorage.removeItem(KEY)
    return true
  } catch {
    return false
  }
}

export function isPersistentSessionEvent(event: StorageEvent): boolean {
  try {
    return (
      event.storageArea === window.localStorage &&
      (event.key === KEY || event.key === null)
    )
  } catch {
    return false
  }
}
