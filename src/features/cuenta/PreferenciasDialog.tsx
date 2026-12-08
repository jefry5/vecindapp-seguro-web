import { useEffect, useState } from 'react'
import { useOperatorSession } from '@/shared/context/OperatorSessionContext'
import { Dialog } from '@/shared/components/Dialog'
import { Button } from '@/shared/components/Button'
import { ApiError, describeApiError } from '@/shared/api/httpClient'
import type { Preferences } from '@/shared/api/types'

function notificationPermission(): NotificationPermission | 'unsupported' {
  return typeof Notification === 'undefined' || !window.isSecureContext
    ? 'unsupported'
    : Notification.permission
}

type PreferenciasDialogProps = {
  preferences: Preferences
  onClose: () => void
  onSave: (intent: Partial<Preferences>) => Promise<void>
  onTestSound: () => Promise<void> | undefined
  onTestNotification: () => string
  audioMessage: 'blocked' | 'error' | 'busy' | null
  syncUnavailable: boolean
}

// Figma: 556:2060 "Preferencias" y 556:2076 "Permiso de notificaciones"
// (paso intermedio antes del prompt nativo del navegador). Abierto desde
// Cuenta y desde Avisos — vive fuera de CuentaDialog para no duplicarlo.
export function PreferenciasDialog({
  preferences,
  onClose,
  onSave,
  onTestSound,
  onTestNotification,
  audioMessage,
  syncUnavailable,
}: PreferenciasDialogProps) {
  const [requestingPermission, setRequestingPermission] = useState(false)

  if (requestingPermission) {
    return (
      <NotificationPermissionView
        onClose={onClose}
        onDone={() => setRequestingPermission(false)}
      />
    )
  }

  return (
    <PreferenciasView
      preferences={preferences}
      onClose={onClose}
      onSave={onSave}
      onTestSound={onTestSound}
      onTestNotification={onTestNotification}
      audioMessage={audioMessage}
      syncUnavailable={syncUnavailable}
      onRequestPermission={() => setRequestingPermission(true)}
    />
  )
}

function PreferenciasView({
  preferences,
  onClose,
  onSave,
  onTestSound,
  onTestNotification,
  audioMessage,
  syncUnavailable,
  onRequestPermission,
}: {
  preferences: Preferences
  onClose: () => void
  onSave: (intent: Partial<Preferences>) => Promise<void>
  onTestSound: () => Promise<void> | undefined
  onTestNotification: () => string
  audioMessage: 'blocked' | 'error' | 'busy' | null
  syncUnavailable: boolean
  onRequestPermission: () => void
}) {
  const { onSessionExpired } = useOperatorSession()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const [permission, setPermission] = useState(notificationPermission)
  const [notificationMessage, setNotificationMessage] = useState('')
  useEffect(() => {
    const refresh = () => setPermission(notificationPermission())
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  async function toggleSound() {
    setSaving(true)
    setError(undefined)
    try {
      await onSave({ sound: !preferences.sound })
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired()
        return
      }
      setError(
        err instanceof Error && !(err instanceof ApiError)
          ? err.message
          : describeApiError(err),
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog title="Avisos y preferencias" onClose={onClose}>
      <p className="text-sm text-neutral-900">
        Los urgentes siempre aparecen en la bandeja.
      </p>
      <p className="text-sm font-semibold text-neutral-900">
        {permission === 'granted'
          ? 'Permiso concedido'
          : permission === 'denied'
            ? 'Bloqueado por el navegador'
            : permission === 'unsupported'
              ? 'Notificaciones no disponibles en este entorno'
              : 'Sin activar'}
      </p>
      <p className="text-xs text-neutral-500">
        Recibe avisos cuando VecindApp esté abierta, pero no visible. No se
        reciben nuevas notificaciones cuando VecindApp está cerrada.
      </p>
      {permission === 'denied' ? (
        <p className="text-xs text-neutral-500">
          Cambia el permiso en la configuración del sitio en tu navegador.
        </p>
      ) : null}
      {permission === 'granted' ? (
        <Button
          variant="secondary"
          onClick={() => setNotificationMessage(onTestNotification())}
        >
          Probar notificación
        </Button>
      ) : null}
      {notificationMessage ? (
        <p role="status" className="text-xs text-neutral-500">
          {notificationMessage}
        </p>
      ) : null}
      {permission === 'default' ? (
        <>
          <Button onClick={onRequestPermission}>
            Activar avisos del navegador
          </Button>
          <p className="text-xs text-neutral-500">
            Habilita las notificaciones en los permisos del sitio.
          </p>
        </>
      ) : null}
      <Button
        variant="secondary"
        disabled={saving}
        onClick={() => void toggleSound()}
      >
        {preferences.sound
          ? 'Desactivar sonido para incidencias'
          : 'Activar sonido para incidencias'}
      </Button>
      <p className="text-xs text-neutral-500">
        Reproduce un sonido breve cuando se detectan nuevas incidencias.
      </p>
      <Button variant="secondary" onClick={() => void onTestSound()}>
        Probar sonido
      </Button>
      {audioMessage ? (
        <p role="status" className="text-xs text-neutral-500">
          {audioMessage === 'blocked'
            ? 'El navegador no permitió reproducir el sonido. Selecciona “Probar sonido” para intentarlo de nuevo.'
            : audioMessage === 'busy'
              ? 'Hay un sonido en curso. Inténtalo de nuevo en un momento.'
              : 'No se pudo reproducir el sonido. Vuelve a intentarlo.'}
        </p>
      ) : null}
      {syncUnavailable ? (
        <p role="status" className="text-xs text-neutral-500">
          La sincronización inmediata de preferencias entre pestañas no está
          disponible.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-[13px] text-danger-600">
          {error}
        </p>
      ) : null}
      <Button variant="secondary" onClick={onClose}>
        Cerrar
      </Button>
    </Dialog>
  )
}

function NotificationPermissionView({
  onClose,
  onDone,
}: {
  onClose: () => void
  onDone: () => void
}) {
  async function allow() {
    if (typeof Notification !== 'undefined') {
      try {
        await Notification.requestPermission()
      } catch {
        // El usuario cerró el prompt nativo del navegador; no es un error de la app.
      }
    }
    onDone()
  }

  return (
    <Dialog title="Permitir avisos del navegador" onClose={onClose}>
      <p className="text-sm text-neutral-900">
        Recibe avisos cuando VecindApp esté abierta, pero no visible.
      </p>
      <p className="text-sm text-neutral-900">
        Puedes continuar sin activar los avisos.
      </p>
      <Button onClick={() => void allow()}>Permitir</Button>
      <Button variant="secondary" onClick={onDone}>
        Ahora no
      </Button>
    </Dialog>
  )
}
