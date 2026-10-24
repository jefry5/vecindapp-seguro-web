import { useState } from 'react'
import { Dialog } from '@/shared/components/Dialog'
import { Button } from '@/shared/components/Button'
import type { Account } from '@/shared/api/types'

type View = 'cuenta' | 'ayuda' | 'conexion'

type CuentaDialogProps = {
  account: Account
  online: boolean
  onClose: () => void
  onLogout: () => void
  onOpenPreferences: () => void
}

// Figma: 539:1932 "Cuenta del operador", 556:2086 "Ayuda rápida",
// 539:1944 "Conexión". El campo DNI que muestra Figma no tiene respaldo
// en el DTO Account de contratos-api.md (solo se envía al registrar,
// nunca se devuelve); se omite en vez de inventarlo.
export function CuentaDialog({
  account,
  online,
  onClose,
  onLogout,
  onOpenPreferences,
}: CuentaDialogProps) {
  const [view, setView] = useState<View>('cuenta')

  if (view === 'ayuda') {
    return <AyudaView onBack={() => setView('cuenta')} onClose={onClose} />
  }
  if (view === 'conexion') {
    return (
      <ConexionView
        online={online}
        onBack={() => setView('cuenta')}
        onClose={onClose}
      />
    )
  }

  const regionLabel =
    account.scope_label ??
    (account.scope.region_ids.length > 0
      ? account.scope.region_ids.join(', ')
      : 'Sin región asignada')

  return (
    <Dialog title="Mi cuenta" onClose={onClose}>
      <p className="text-base text-neutral-900">{account.name}</p>
      <p className="text-sm text-neutral-900">Región: {regionLabel}</p>
      <div className="flex flex-col gap-0.5">
        <p className="text-xs text-neutral-500">Correo institucional</p>
        <p className="text-sm text-neutral-900">{account.email}</p>
      </div>
      <p className="text-xs text-neutral-500">
        Tu institución gestiona el acceso.
      </p>
      <Button variant="secondary" onClick={onOpenPreferences}>
        Preferencias de avisos
      </Button>
      <Button variant="secondary" onClick={() => setView('ayuda')}>
        Ayuda para revisar
      </Button>
      <Button variant="secondary" onClick={() => setView('conexion')}>
        Estado de conexión
      </Button>
      <Button variant="secondary" onClick={onLogout}>
        Cerrar sesión
      </Button>
      <Button variant="secondary" onClick={onClose}>
        Cerrar
      </Button>
    </Dialog>
  )
}

function AyudaView({
  onBack,
  onClose,
}: {
  onBack: () => void
  onClose: () => void
}) {
  return (
    <Dialog title="Guía para revisar una incidencia" onClose={onClose}>
      <p className="text-sm font-semibold text-neutral-900">
        1 · Prioriza la verificación
      </p>
      <p className="text-sm text-neutral-900">
        Rojo: urgente. Ámbar: media. La IA detecta; tú verificas.
      </p>
      <p className="text-sm font-semibold text-neutral-900">
        2 · Revisa la evidencia y su contexto
      </p>
      <p className="text-sm text-neutral-900">
        Revisa cámara, hora y lugar. El ojo muestra los revisores. Ver el clip
        no reserva el caso.
      </p>
      <p className="text-sm font-semibold text-neutral-900">
        3 · Registra una sola decisión
      </p>
      <p className="text-sm text-neutral-900">
        Confirma y avisa, o descarta con un motivo. Si alguien decide primero,
        verás su nombre y seguirás en solo lectura.
      </p>
      <p className="text-sm text-neutral-900">
        Enviado indica entrega del aviso; no lectura ni respuesta.
      </p>
      <div className="flex gap-3">
        <Button variant="secondary" onClick={onBack}>
          Volver
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Cerrar
        </Button>
      </div>
    </Dialog>
  )
}

function ConexionView({
  online,
  onBack,
  onClose,
}: {
  online: boolean
  onBack: () => void
  onClose: () => void
}) {
  return (
    <Dialog title="Estado de conexión" onClose={onClose}>
      <p className="text-base font-semibold text-neutral-700">
        {online ? '● Conectado' : '● Sin conexión'}
      </p>
      <p className="text-sm text-neutral-500">
        La evidencia del caso se conserva. Las decisiones requieren conexión.
      </p>
      {/* Figma (539:1944) incluye un botón "Desconectar": parece un control
          de demostración del prototipo, no una acción real de producto
          (AGENTS.md prohíbe publicar controles QA como funciones de
          producto), así que no se implementa. */}
      <div className="flex gap-3">
        <Button variant="secondary" onClick={onBack}>
          Volver
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Cerrar
        </Button>
      </div>
    </Dialog>
  )
}
