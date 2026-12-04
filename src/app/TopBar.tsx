import type { Account } from '@/shared/api/types'
import { BellIcon, MenuIcon } from '@/shared/components/icons'

type TopBarProps = {
  account: Account | null
  online: boolean
  unreadCount: number | null
  noticesStale: boolean
  onOpenAccount: () => void
  onOpenAvisos: () => void
  onLogout: () => void
  onOpenSidebar: () => void
}

const ROLE_LABEL: Record<string, string> = {
  autoridad: 'Autoridad',
}

/**
 * Barra superior clara (la navegación vive en `Sidebar`): título del panel +
 * estado de conexión + perfil del operador, siguiendo la estructura de
 * referencia (barra lateral oscura + topbar clara con el bloque de usuario).
 */
export function TopBar({
  account,
  online,
  unreadCount,
  noticesStale,
  onOpenAccount,
  onOpenAvisos,
  onLogout,
  onOpenSidebar,
}: TopBarProps) {
  const initial = account?.name.trim().charAt(0).toUpperCase() ?? '?'
  const roleLabel = account ? (ROLE_LABEL[account.role] ?? account.role) : ''

  return (
    <header className="sticky top-0 z-40 flex h-16 w-full shrink-0 items-center gap-3 border-b border-neutral-200 bg-white px-3 shadow-sm sm:px-6">
      <button
        type="button"
        onClick={onOpenSidebar}
        aria-label="Abrir navegación"
        className="flex size-10 shrink-0 items-center justify-center rounded-xl text-neutral-700 outline-none hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 lg:hidden"
      >
        <MenuIcon className="size-5" />
      </button>

      <div>
        <p className="text-base font-bold tracking-wide text-neutral-900 uppercase sm:text-lg">
          Panel de operaciones
        </p>
        <p
          className="hidden items-center gap-1.5 text-xs text-neutral-500 sm:flex"
          role="status"
        >
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${online ? 'bg-success-600' : 'bg-danger-600'}`}
          />
          {online ? 'Conectado' : 'Sin conexión'}
          {account?.scope_label ? ` · ${account.scope_label}` : ''}
        </p>
      </div>

      <button
        type="button"
        onClick={onOpenAvisos}
        aria-label={`${unreadCount === null ? 'Avisos, cantidad sin confirmar' : unreadCount >= 10 ? 'Avisos, más de 9 avisos sin leer' : `Avisos, ${unreadCount} avisos sin leer`}${noticesStale ? ', información posiblemente desactualizada' : ''}`}
        title="Avisos"
        className="relative ml-auto flex size-10 shrink-0 items-center justify-center rounded-xl text-neutral-700 outline-none hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      >
        <BellIcon className="size-5" />
        {noticesStale ? (
          <span
            aria-hidden="true"
            title="Información de avisos desactualizada"
            className="absolute right-0 bottom-0 size-2 rounded-full bg-danger-600"
          />
        ) : null}
        {(unreadCount ?? 0) > 0 ? (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger-600 px-1 text-[10px] font-bold text-white"
          >
            {unreadCount !== null && unreadCount >= 10 ? '9+' : unreadCount}
          </span>
        ) : null}
      </button>

      {account ? (
        <div className="flex items-center gap-2.5 border-l border-neutral-200 pl-3">
          <button
            type="button"
            onClick={onOpenAccount}
            className="flex items-center gap-2.5 rounded-xl px-1.5 py-1 outline-none hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700"
            >
              {initial}
            </span>
            <span className="hidden flex-col items-start sm:flex">
              <span className="max-w-40 truncate text-sm font-semibold text-neutral-900">
                {account.name}
              </span>
              <span className="inline-flex w-fit items-center rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-brand-700 uppercase">
                {roleLabel}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="hidden h-9 shrink-0 items-center rounded-xl border border-neutral-200 bg-white px-3 text-sm font-semibold text-neutral-700 outline-none hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 sm:flex"
          >
            Cerrar sesión
          </button>
        </div>
      ) : null}
    </header>
  )
}
