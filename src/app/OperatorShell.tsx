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
import { CloseIcon } from '@/shared/components/icons'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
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
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const handleSessionExpired = useCallback(() => {
    clearSessionToken()
    void navigate('/iniciar-sesion', { replace: true })
  }, [navigate])

  useEffect(() => {
    if (!sidebarOpen) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSidebarOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [sidebarOpen])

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
      <div className="flex h-svh bg-neutral-50">
        <Sidebar className="hidden lg:flex" />
        {sidebarOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              type="button"
              aria-label="Cerrar navegación"
              onClick={() => setSidebarOpen(false)}
              className="animate-dialog-backdrop absolute inset-0 bg-neutral-900/50"
            />
            <div className="animate-sidebar-in relative flex h-full">
              <Sidebar onNavigate={() => setSidebarOpen(false)} />
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Cerrar navegación"
                className="mt-2 ml-2 flex size-10 shrink-0 items-center justify-center rounded-xl text-white outline-none hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <CloseIcon className="size-5" />
              </button>
            </div>
          </div>
        ) : null}
        <div className="flex h-svh flex-1 flex-col overflow-y-auto">
          <TopBar
            account={account}
            online={online}
            onOpenAccount={() => setDialog('cuenta')}
            onOpenAvisos={() => setDialog('avisos')}
            onLogout={() => void handleLogout()}
            onOpenSidebar={() => setSidebarOpen(true)}
          />
          <Outlet />
        </div>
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
