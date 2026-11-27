import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useOperatorSession } from '@/shared/context/OperatorSessionContext'
import { Dialog } from '@/shared/components/Dialog'
import { Button } from '@/shared/components/Button'
import { ApiError, describeApiError } from '@/shared/api/httpClient'
import { describeEventType, describeSeverity } from '@/shared/eventCatalog'
import { listAuthorityNotices } from './api'
import type { Notice } from './types'

type AvisosDialogProps = {
  onClose: () => void
  onOpenPreferences: () => void
}

// Figma: 556:2099 "Notificaciones" ("Avisos de tu región"). NTF-LIST no
// expone nombre de negocio/cámara para kind=authority (solo el ejemplo
// kind=nearby trae esos campos); las filas muestran lo que el contrato sí
// confirma y abren EVT-GET real al seleccionarlas.
export function AvisosDialog({
  onClose,
  onOpenPreferences,
}: AvisosDialogProps) {
  const navigate = useNavigate()
  const { onSessionExpired } = useOperatorSession()
  const [notices, setNotices] = useState<Notice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()

  useEffect(() => {
    const controller = new AbortController()
    listAuthorityNotices(controller.signal)
      .then((page) => setNotices(page.items))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        if (error instanceof ApiError && error.status === 401) {
          onSessionExpired()
          return
        }
        setError(describeApiError(error))
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [onSessionExpired])

  function openCase(eventId: string) {
    onClose()
    void navigate(`/centro/incidencias/${eventId}`)
  }

  return (
    <Dialog title="Avisos de tu región" onClose={onClose}>
      <p className="text-sm text-neutral-900">
        Abre los avisos sin perder tu revisión.
      </p>
      {loading ? <p className="text-sm text-neutral-500">Cargando…</p> : null}
      {error ? (
        <p role="alert" className="text-[13px] text-danger-600">
          {error}
        </p>
      ) : null}
      {!loading && !error && notices.length === 0 ? (
        <p className="text-sm text-neutral-500">No tienes avisos nuevos.</p>
      ) : null}
      <ul className="flex w-full flex-col gap-2">
        {notices.map((notice) => (
          <li key={notice.event_id}>
            <button
              type="button"
              onClick={() => openCase(notice.event_id)}
              className="flex w-full min-w-0 flex-col gap-1 rounded-lg border border-neutral-200 bg-white p-2 text-left outline-none hover:border-neutral-300 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              <span className="inline-flex w-fit items-center rounded-full bg-danger-600/10 px-2 py-0.5 text-[11px] font-semibold text-danger-600">
                {statusLabel(notice)}
              </span>
              <p className="text-sm font-semibold text-neutral-900">
                {describeEventType(notice.type)}
              </p>
              <p className="text-xs font-medium break-all text-neutral-500">
                {notice.event_id} · {relativeTime(notice.occurred_at)}
              </p>
            </button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" onClick={onOpenPreferences}>
        Preferencias de avisos
      </Button>
      <Button variant="secondary" onClick={onClose}>
        Cerrar
      </Button>
    </Dialog>
  )
}

function statusLabel(notice: Notice): string {
  if (notice.review_status === 'confirmed') return 'CONFIRMADA'
  if (notice.review_status === 'dismissed') return 'DESCARTADA'
  return `${describeSeverity(notice.severity).toUpperCase()} · NUEVA`
}

function relativeTime(iso: string): string {
  const minutes = Math.max(
    0,
    Math.round((Date.now() - new Date(iso).getTime()) / 60000),
  )
  if (minutes < 1) return 'Hace instantes'
  if (minutes < 60) return `Hace ${minutes} min`
  const hours = Math.round(minutes / 60)
  return `Hace ${hours} h`
}
