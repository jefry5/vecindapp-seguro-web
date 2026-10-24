import { useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useNavigate } from 'react-router'
import { getCurrentAccount, logout } from '@/shared/api/session'
import { ApiError, NetworkError } from '@/shared/api/httpClient'
import type { Account, Preferences } from '@/shared/api/types'
import { useOnlineStatus } from '@/shared/hooks/useOnlineStatus'
import { CuentaDialog } from '@/features/cuenta/CuentaDialog'
import { PreferenciasDialog } from '@/features/cuenta/PreferenciasDialog'
import { AvisosDialog } from '@/features/avisos/AvisosDialog'
import { OperatorHeader } from './OperatorHeader'
import { OperatorSessionContext } from '@/shared/context/OperatorSessionContext'

type DialogKind = 'cuenta' | 'avisos' | 'preferencias' | null

// Capa de composición (src/app/ puede importar de src/features/*; un
// módulo de features no puede importar de otro — docs/estructura.md).
// Centraliza AUTH-ME, el 401→/iniciar-sesion (única fuente: todo consumidor
// de la API lee `onSessionExpired` de aquí en vez de redefinirlo) y los
// diálogos que el header abre.
export function OperatorShell() {
  const navigate = useNavigate()
  const online = useOnlineStatus()

  const [account, setAccount] = useState<Account | null>(null)
  const [preferences, setPreferences] = useState<Preferences | null>(null)
  const [sessionError, setSessionError] = useState<string>()
  const [dialog, setDialog] = useState<DialogKind>(null)

  const handleSessionExpired = useCallback(() => {
    void navigate('/iniciar-sesion', { replace: true })
  }, [navigate])

  useEffect(() => {
    const controller = new AbortController()
    getCurrentAccount(controller.signal)
      .then((result) => {
        setAccount(result.account)
        setPreferences(result.preferences)
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) {
          handleSessionExpired()
          return
        }
        if (error instanceof NetworkError) {
          setSessionError('No se pudo conectar con el servidor.')
          return
        }
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setSessionError('No se pudo confirmar la sesión.')
        }
      })
    return () => controller.abort()
  }, [handleSessionExpired])

  async function handleLogout() {
    try {
      await logout()
    } finally {
      void navigate('/iniciar-sesion', { replace: true })
    }
  }

  const sessionValue = useMemo(
    () => ({
      account,
      preferences,
      online,
      onPreferencesChanged: setPreferences,
      onSessionExpired: handleSessionExpired,
    }),
    [account, preferences, online, handleSessionExpired],
  )

  return (
    <OperatorSessionContext.Provider value={sessionValue}>
      <div className="flex min-h-svh flex-col bg-neutral-50">
        <OperatorHeader
          account={account}
          online={online}
          onOpenAccount={() => setDialog('cuenta')}
          onOpenAvisos={() => setDialog('avisos')}
        />
        {sessionError ? (
          <p
            role="alert"
            className="px-4 pt-2 text-[13px] text-danger-600 sm:px-6"
          >
            {sessionError}
          </p>
        ) : null}
        <Outlet />
      </div>
      {dialog === 'cuenta' && account ? (
        <CuentaDialog
          account={account}
          online={online}
          onClose={() => setDialog(null)}
          onLogout={() => void handleLogout()}
          onOpenPreferences={() => setDialog('preferencias')}
        />
      ) : null}
      {dialog === 'preferencias' && preferences ? (
        <PreferenciasDialog
          preferences={preferences}
          onClose={() => setDialog(null)}
          onChanged={setPreferences}
        />
      ) : null}
      {dialog === 'avisos' ? (
        <AvisosDialog
          onClose={() => setDialog(null)}
          onOpenPreferences={() => setDialog('preferencias')}
        />
      ) : null}
    </OperatorSessionContext.Provider>
  )
}
