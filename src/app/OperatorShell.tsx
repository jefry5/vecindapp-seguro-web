import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, Outlet, useNavigate } from 'react-router'
import { getCurrentAccount, logout } from '@/shared/api/session'
import {
  ApiError,
  NetworkError,
  clearSessionToken,
  hasSessionToken,
} from '@/shared/api/httpClient'
import { isAuthority, type Account, type Preferences } from '@/shared/api/types'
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
// diálogos que el header abre. Las rutas protegidas solo se montan cuando
// AUTH-ME confirma la sesión y el rol autoridad.
export function OperatorShell() {
  const navigate = useNavigate()
  const online = useOnlineStatus()
  // El token vive solo en memoria (httpClient): sin él no hay sesión que
  // confirmar y no se hace ninguna petición autenticada.
  const hasToken = hasSessionToken()

  const [account, setAccount] = useState<Account | null>(null)
  const [preferences, setPreferences] = useState<Preferences | null>(null)
  const [sessionError, setSessionError] = useState<string>()
  const [dialog, setDialog] = useState<DialogKind>(null)

  const handleSessionExpired = useCallback(() => {
    clearSessionToken()
    void navigate('/iniciar-sesion', { replace: true })
  }, [navigate])

  useEffect(() => {
    if (!hasToken) return
    const controller = new AbortController()
    getCurrentAccount(controller.signal)
      .then((result) => {
        if (!isAuthority(result.account)) {
          // Sesión válida de otro rol: se revoca y se vuelve al acceso.
          void logout()
            .catch(() => undefined)
            .then(handleSessionExpired)
          return
        }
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
  }, [hasToken, handleSessionExpired])

  async function handleLogout() {
    // logout() olvida el token local aunque la revocación falle; en ambos
    // casos se vuelve al acceso.
    await logout().catch(() => undefined)
    void navigate('/iniciar-sesion', { replace: true })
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

  if (!hasToken) {
    return <Navigate to="/iniciar-sesion" replace />
  }

  // Hasta que AUTH-ME confirme sesión y rol no se monta ninguna pantalla
  // protegida (ni la cabecera con datos de cuenta, ni sus peticiones).
  if (!account || !preferences) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-neutral-50 px-4">
        {sessionError ? (
          <p role="alert" className="text-[13px] text-danger-600">
            {sessionError}
          </p>
        ) : (
          <p role="status" className="text-sm text-neutral-500">
            Verificando sesión…
          </p>
        )}
      </main>
    )
  }

  return (
    <OperatorSessionContext.Provider value={sessionValue}>
      <div className="flex min-h-svh flex-col bg-neutral-50">
        <OperatorHeader
          account={account}
          online={online}
          onOpenAccount={() => setDialog('cuenta')}
          onOpenAvisos={() => setDialog('avisos')}
        />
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
