import { useNavigate } from 'react-router'
import { Dialog } from '@/shared/components/Dialog'
import { Button } from '@/shared/components/Button'
import { describeEventType, describeSeverity } from '@/shared/eventCatalog'
import type { useNotices } from './useNotices'
import type { Notice } from './types'

type AvisosDialogProps = {
  notices: ReturnType<typeof useNotices>
  onClose: () => void
  onOpenPreferences: () => void
}

export function AvisosDialog({
  notices,
  onClose,
  onOpenPreferences,
}: AvisosDialogProps) {
  const navigate = useNavigate()
  function openCase(notice: Notice) {
    if (!notice.acknowledged_at) notices.acknowledge(notice)
    onClose()
    void navigate(`/centro/incidencias/${encodeURIComponent(notice.event_id)}`)
  }

  return (
    <Dialog title="Avisos de tu región" onClose={onClose}>
      <p className="text-sm text-neutral-900">
        Abre los avisos sin perder tu revisión.
      </p>
      {notices.loading ? (
        <p role="status" className="text-sm text-neutral-500">
          {notices.loaded ? 'Actualizando avisos...' : 'Cargando avisos...'}
        </p>
      ) : null}
      {notices.listError ? (
        <p role="alert" className="text-sm text-danger-600">
          {notices.loaded
            ? `No se pudieron actualizar los avisos: ${notices.listError}`
            : notices.listError}
        </p>
      ) : null}
      {!notices.loading &&
      !notices.listError &&
      notices.loaded &&
      notices.items.length === 0 ? (
        <p className="text-sm text-neutral-500">No tienes avisos.</p>
      ) : null}
      {notices.listError ? (
        <Button variant="secondary" onClick={notices.retryList}>
          Reintentar actualización
        </Button>
      ) : null}
      {notices.countError ? (
        <p role="status" className="text-xs text-neutral-500">
          No se pudo actualizar el contador: {notices.countError}
        </p>
      ) : null}
      <ul className="flex w-full flex-col gap-2">
        {notices.items.map((notice) => (
          <li key={notice.event_id}>
            <button
              type="button"
              onClick={() => openCase(notice)}
              className={`relative flex w-full min-w-0 flex-col gap-1 rounded-lg border border-neutral-200 p-2 pr-8 text-left outline-none hover:border-neutral-300 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${notice.acknowledged_at === null ? 'bg-brand-50' : 'bg-white'}`}
            >
              <span className="text-xs text-neutral-500">
                {notice.acknowledged_at === null ? 'Sin leer' : 'Leído'}
              </span>
              <span
                aria-hidden="true"
                className="absolute top-1/2 right-2 flex size-2.5 -translate-y-1/2 items-center justify-center"
              >
                {notice.acknowledged_at === null ? (
                  <span className="size-2.5 rounded-full bg-brand-600" />
                ) : null}
              </span>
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
      {notices.moreError ? (
        <p role="alert" className="text-sm text-danger-600">
          No se pudieron cargar más avisos. {notices.moreError}
        </p>
      ) : null}
      {notices.gapPending ? (
        <p role="status" className="text-xs text-neutral-500">
          Hay avisos pendientes de actualizar; la recuperación continuará en el
          siguiente sondeo.
        </p>
      ) : null}
      {notices.listStale ? (
        <p role="status" className="text-xs text-neutral-500">
          Los avisos antiguos pueden estar desactualizados.
        </p>
      ) : null}
      {notices.paginationBroken ? (
        <Button variant="secondary" onClick={notices.resetPagination}>
          Reiniciar paginación
        </Button>
      ) : null}
      {notices.cursor && !notices.paginationBroken && !notices.gapPending ? (
        <Button
          variant="secondary"
          onClick={notices.loadMore}
          disabled={notices.loadingMore}
        >
          {notices.loadingMore
            ? 'Cargando más...'
            : notices.moreError
              ? 'Reintentar'
              : 'Cargar más'}
        </Button>
      ) : null}
      {notices.countStale ? (
        <p role="status" className="text-xs text-neutral-500">
          El contador de avisos podría estar desactualizado.
        </p>
      ) : null}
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
