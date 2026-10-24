// Tipos de contratos-api.md rev. 1.3 compartidos por acceso y
// centro-operativo (Account aparece en AUTH-LOGIN/VERIFY/ME y se usa en la
// cabecera del centro operativo).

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

export function isAccount(value: unknown): value is Account {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.email === 'string' &&
    (v.role === 'negocio' || v.role === 'autoridad') &&
    typeof v.status === 'string'
  )
}
