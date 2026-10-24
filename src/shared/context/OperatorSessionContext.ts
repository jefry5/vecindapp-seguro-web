import { createContext, useContext } from 'react'
import type { Account, Preferences } from '@/shared/api/types'

export type OperatorSession = {
  account: Account | null
  preferences: Preferences | null
  online: boolean
  onPreferencesChanged: (preferences: Preferences) => void
  /** Única fuente de "sesión expirada → /iniciar-sesion"; todo 401 debe pasar por aquí. */
  onSessionExpired: () => void
}

export const OperatorSessionContext = createContext<OperatorSession | null>(
  null,
)

/** Cuenta/avisos/centro-operativo leen la sesión aquí en vez de pedir AUTH-ME cada uno. */
export function useOperatorSession(): OperatorSession {
  const context = useContext(OperatorSessionContext)
  if (!context) {
    throw new Error('useOperatorSession debe usarse dentro de <OperatorShell>.')
  }
  return context
}
