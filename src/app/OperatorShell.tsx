import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { Navigate, Outlet, useNavigate } from 'react-router'
import { getCurrentAccount, logout } from '@/shared/api/session'
import {
  ApiError,
  NetworkError,
  getSessionRevision,
  getSessionNotice,
  hasSessionToken,
  isPersistenceUnavailable,
  subscribeSession,
} from '@/shared/api/httpClient'
import { isAuthority, type Account, type Preferences } from '@/shared/api/types'
import { useOnlineStatus } from '@/shared/hooks/useOnlineStatus'
import { CuentaDialog } from '@/features/cuenta/CuentaDialog'
import { PreferenciasDialog } from '@/features/cuenta/PreferenciasDialog'
import { AvisosDialog } from '@/features/avisos/AvisosDialog'
import { useNotices } from '@/features/avisos/useNotices'
import { CloseIcon } from '@/shared/components/icons'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { OperatorSessionContext } from '@/shared/context/OperatorSessionContext'
import { PreferencesCoordinator } from './preferencesCoordinator'
import { IncidentAudio, type AudioMessage } from './incidentAudio'
import { IncidentPresence } from './incidentPresence'
import { IncidentNotifications } from './incidentNotifications'

type DialogKind = 'cuenta' | 'avisos' | 'preferencias' | null

// Capa de composición (src/app/ puede importar de src/features/*; un
// módulo de features no puede importar de otro — docs/estructura.md).
// Centraliza AUTH-ME, el 401→/iniciar-sesion (única fuente: todo consumidor
// de la API lee `onSessionExpired` de aquí en vez de redefinirlo) y los
// diálogos que el header abre. Las rutas protegidas solo se montan cuando
// AUTH-ME confirma la sesión y el rol autoridad.
export function OperatorShell() {
  const revision = useSyncExternalStore(subscribeSession, getSessionRevision)
  return <OperatorSession key={revision} />
}

function OperatorSession() {
  const navigate = useNavigate()
  const online = useOnlineStatus()
  const hasToken = hasSessionToken()

  const [account, setAccount] = useState<Account | null>(null)
  const [preferences, setPreferences] = useState<Preferences | null>(null)
  const [sessionError, setSessionError] = useState<string>()
  const [validationAttempt, setValidationAttempt] = useState(0)
  const [storageWarning, setStorageWarning] = useState(isPersistenceUnavailable)
  const [dialog, setDialog] = useState<DialogKind>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [audioMessage, setAudioMessage] = useState<AudioMessage>(null)
  const [syncUnavailable, setSyncUnavailable] = useState(false)
  const audio = useRef<IncidentAudio | null>(null)
  const coordinator = useRef<PreferencesCoordinator | null>(null)
  const presence = useRef<IncidentPresence | null>(null)
  const notifications = useRef<IncidentNotifications | null>(null)
  const dialogRef = useRef(dialog)
  const preferencesRef = useRef(preferences)
  const notices = useNotices(
    Boolean(hasToken && account && preferences),
    online,
    account?.id ?? null,
  )
  const openNotices = notices.open

  useEffect(() => {
    dialogRef.current = dialog
  }, [dialog])

  // Register before the account-validation effect; failure only disables 3C.
  useEffect(() => {
    let instance: IncidentPresence | null = null
    try {
      instance = new IncidentPresence()
      presence.current = instance
    } catch {
      /* Unsupported browser. */
    }
    return () => {
      notifications.current?.dispose()
      notifications.current = null
      instance?.dispose()
      if (presence.current === instance) presence.current = null
    }
  }, [])

  useEffect(() => {
    const instance = presence.current
    if (!account || !instance) return
    let cancelled = false
    const revision = getSessionRevision()
    void instance.join(account.id).catch(() => false)
    if (!globalThis.crypto?.subtle)
      return () => {
        cancelled = true
      }
    void crypto.subtle
      .digest('SHA-256', new TextEncoder().encode(account.id))
      .then((digest) => {
        if (
          cancelled ||
          presence.current !== instance ||
          revision !== getSessionRevision()
        )
          return
        const tag = Array.from(new Uint8Array(digest), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join('')
        const consumer = new IncidentNotifications(
          account.id,
          revision,
          instance,
          tag,
          () => {
            if (dialogRef.current === 'avisos') return
            if (
              dialogRef.current ||
              document.querySelector('[role="dialog"], dialog[open]') ||
              window.location.pathname === '/centro' ||
              window.location.pathname.startsWith('/centro/') ||
              document.activeElement?.matches(
                'input, textarea, select, [contenteditable="true"]',
              )
            )
              return
            openNotices()
            setDialog('avisos')
          },
        )
        notifications.current = consumer
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      notifications.current?.dispose()
      notifications.current = null
    }
  }, [account, openNotices])

  const handleSessionExpired = useCallback(() => {
    // El cliente ya invalidó la sesión asociada al 401. Una respuesta tardía
    // no debe cerrar una sesión distinta iniciada mientras tanto.
    if (!hasSessionToken()) {
      const notice = getSessionNotice()
      void navigate('/iniciar-sesion', {
        replace: true,
        state: notice ? { notice } : undefined,
      })
    }
  }, [navigate])

  useEffect(() => {
    if (!account) return
    const player = new IncidentAudio(
      account.id,
      getSessionRevision(),
      () => Boolean(preferencesRef.current?.sound),
      setAudioMessage,
    )
    const sync = new PreferencesCoordinator(
      account.id,
      (next) => {
        preferencesRef.current = next
        if (!next.sound) player.disableAutomatic()
        setPreferences(next)
      },
      () => setSyncUnavailable(true),
    )
    audio.current = player
    coordinator.current = sync
    const prepareAudio = (event: Event) => {
      if (event.isTrusted) player.prepare()
    }
    document.addEventListener('pointerdown', prepareAudio)
    document.addEventListener('keydown', prepareAudio)
    return () => {
      document.removeEventListener('pointerdown', prepareAudio)
      document.removeEventListener('keydown', prepareAudio)
      player.dispose()
      sync.dispose()
      if (audio.current === player) audio.current = null
      if (coordinator.current === sync) coordinator.current = null
    }
  }, [account])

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
    let cancelled = false
    getCurrentAccount(controller.signal)
      .then((result) => {
        if (cancelled) return
        if (!isAuthority(result.account)) {
          // Sesión válida de otro rol: se revoca y se vuelve al acceso.
          void logout()
            .catch(() => undefined)
            .then(handleSessionExpired)
          return
        }
        setAccount(result.account)
        preferencesRef.current = result.preferences
        setPreferences(result.preferences)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        if (error instanceof ApiError && error.status === 401) {
          handleSessionExpired()
          return
        }
        if (error instanceof NetworkError) {
          setSessionError('No se pudo conectar con el servidor.')
          return
        }
        if (error instanceof ApiError && error.status === 403) {
          setSessionError('No tienes permiso para acceder a esta aplicación.')
          return
        }
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setSessionError('No se pudo confirmar la sesión.')
        }
      })
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [hasToken, handleSessionExpired, validationAttempt])

  function handleOpenAvisos() {
    notices.open()
    setDialog('avisos')
  }

  async function handleLogout() {
    // logout() olvida el token local aunque la revocación falle; en ambos
    // casos se vuelve al acceso.
    let notice: string | undefined
    notifications.current?.dispose()
    notifications.current = null
    presence.current?.dispose()
    presence.current = null
    audio.current?.dispose()
    coordinator.current?.dispose()
    audio.current = null
    coordinator.current = null
    try {
      await logout()
    } catch {
      notice =
        'Se cerró la sesión localmente, pero no se pudo confirmar la revocación o la eliminación del almacenamiento. Comprueba tu conexión.'
    }
    if (!hasSessionToken()) {
      void navigate('/iniciar-sesion', {
        replace: true,
        state: notice ? { notice } : undefined,
      })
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

  if (!hasToken) {
    return (
      <Navigate
        to="/iniciar-sesion"
        replace
        state={
          isPersistenceUnavailable()
            ? {
                notice:
                  'No se pudo comprobar o limpiar el almacenamiento. Una sesión anterior podría seguir disponible en el navegador.',
              }
            : getSessionNotice()
              ? { notice: getSessionNotice() }
              : undefined
        }
      />
    )
  }

  // Hasta que AUTH-ME confirme sesión y rol no se monta ninguna pantalla
  // protegida (ni la cabecera con datos de cuenta, ni sus peticiones).
  if (!account || !preferences) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-neutral-50 px-4">
        {sessionError ? (
          <div className="flex flex-col items-center gap-3">
            <p role="alert" className="text-[13px] text-danger-600">
              {sessionError}
            </p>
            <button
              type="button"
              className="text-sm font-semibold text-brand-600 underline"
              onClick={() => {
                setSessionError(undefined)
                setValidationAttempt((value) => value + 1)
              }}
            >
              Reintentar
            </button>
          </div>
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
      {notices.acknowledgmentError ? (
        <p
          role="alert"
          className="fixed top-4 right-4 z-50 max-w-sm rounded-xl bg-neutral-900 p-4 text-sm text-white"
        >
          {notices.acknowledgmentError}
        </p>
      ) : null}
      {storageWarning ? (
        <div
          role="alert"
          className="fixed right-4 bottom-4 z-50 max-w-sm rounded-xl bg-neutral-900 p-4 text-sm text-white"
        >
          No se pudo confirmar el almacenamiento o la eliminación de una sesión
          anterior. Podrías tener que iniciar sesión al recargar; revisa el
          almacenamiento del navegador si compartes este equipo.
          <button
            type="button"
            className="ml-2 underline"
            onClick={() => setStorageWarning(false)}
          >
            Cerrar
          </button>
        </div>
      ) : null}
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
            unreadCount={notices.count}
            noticesStale={notices.countStale}
            onOpenAccount={() => setDialog('cuenta')}
            onOpenAvisos={handleOpenAvisos}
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
          onSave={async (intent) => {
            if (!coordinator.current)
              throw new Error(
                'Preferencias no disponibles. Inténtalo de nuevo.',
              )
            await coordinator.current.save(intent)
          }}
          onTestSound={() => audio.current?.test()}
          onTestNotification={() =>
            notifications.current?.test() ??
            'Las notificaciones no están disponibles en este momento.'
          }
          audioMessage={audioMessage}
          syncUnavailable={syncUnavailable}
        />
      ) : null}
      {dialog === 'avisos' ? (
        <AvisosDialog
          notices={notices}
          onClose={() => {
            notices.close()
            setDialog(null)
          }}
          onOpenPreferences={() => {
            notices.close()
            setDialog('preferencias')
          }}
        />
      ) : null}
    </OperatorSessionContext.Provider>
  )
}
