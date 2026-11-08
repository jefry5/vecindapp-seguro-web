// Tipos de contratos-api.md rev. 1.3 compartidos por acceso,
// centro-operativo, avisos y cuenta (Account/Preferences aparecen en
// AUTH-LOGIN/VERIFY/ME/PREFS).

export type Scope = {
  business_ids: string[]
  institution_id: string | null
  region_ids: string[]
}

export type Account = {
  id: string
  name: string
  email: string
  role: 'negocio' | 'autoridad'
  scope: Scope
  email_verified_at: string | null
  status: string
  phone?: string
  scope_label: string | null
}

export type Preferences = {
  hide_details: boolean
  sound: boolean
  vibration: boolean
}

function isScope(value: unknown): value is Scope {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    Array.isArray(v.business_ids) &&
    Array.isArray(v.region_ids) &&
    (v.institution_id === null || typeof v.institution_id === 'string')
  )
}

export function isAccount(value: unknown): value is Account {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.email === 'string' &&
    (v.role === 'negocio' || v.role === 'autoridad') &&
    typeof v.status === 'string' &&
    isScope(v.scope) &&
    (v.scope_label === null || typeof v.scope_label === 'string')
  )
}

/**
 * La web operativa es para autoridades (docs/producto.md). Es solo una
 * guarda de navegación: los permisos reales los valida el backend.
 */
export function isAuthority(account: Account): boolean {
  return account.role === 'autoridad'
}

export function isPreferences(value: unknown): value is Preferences {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.hide_details === 'boolean' &&
    typeof v.sound === 'boolean' &&
    typeof v.vibration === 'boolean'
  )
}
