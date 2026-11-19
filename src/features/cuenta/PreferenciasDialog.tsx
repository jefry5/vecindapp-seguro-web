import { useState } from 'react'
import { useOperatorSession } from '@/shared/context/OperatorSessionContext'
import { Dialog } from '@/shared/components/Dialog'
import { Button } from '@/shared/components/Button'
import { ApiError, describeApiError } from '@/shared/api/httpClient'
import { updatePreferences } from '@/shared/api/session'
import type { Preferences } from '@/shared/api/types'

type PreferenciasDialogProps = {
  preferences: Preferences
  onClose: () => void
  onChanged: (preferences: Preferences) => void
}

// Figma: 556:2060 "Preferencias" y 556:2076 "Permiso de notificaciones"
// (paso intermedio antes del prompt nativo del navegador). Abierto desde
// Cuenta y desde Avisos — vive fuera de CuentaDialog para no duplicarlo.
export function PreferenciasDialog({
  preferences,
  onClose,
  onChanged,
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
      onChanged={onChanged}
      onRequestPermission={() => setRequestingPermission(true)}
    />
  )
}

function PreferenciasView({
  preferences,
  onClose,
  onChanged,
  onRequestPermission,
}: {
  preferences: Preferences
  onClose: () => void
  onChanged: (preferences: Preferences) => void
  onRequestPermission: () => void
}) {
  const { onSessionExpired } = useOperatorSession()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const permission =
    typeof Notification !== 'undefined' ? Notification.permission : 'denied'

  async function toggleSound() {
    setSaving(true)
    setError(undefined)
    try {
      const next = await updatePreferences({
        ...preferences,
        sound: !preferences.sound,
      })
      onChanged(next)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired()
        return
      }
      setError(describeApiError(err))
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
          ? 'Activado'
          : permission === 'denied'
            ? 'Bloqueado por el navegador'
            : 'Sin activar'}
      </p>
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
          ? 'Desactivar sonido para urgentes'
          : 'Activar sonido para urgentes'}
      </Button>
      <p className="text-xs text-neutral-500">
        Un sonido por urgente. Los avisos visuales permanecen.
      </p>
      <p className="text-sm text-neutral-900">
        Fuera de la web: aviso discreto, sin detalles del caso.
      </p>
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
        Recibe avisos de tu región en otras pestañas.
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
