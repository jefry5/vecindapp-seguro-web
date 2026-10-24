import { useEffect, useState } from 'react'
import type { Account } from '@/shared/api/types'

type AppHeaderProps = {
  account: Account | null
  onLogout: () => void
}

/** Figma: App bar (538:905 desktop, 538:18631 móvil). */
export function AppHeader({ account, onLogout }: AppHeaderProps) {
  const online = useOnlineStatus()

  return (
    <header className="flex h-16 w-full items-center gap-4 bg-brand-900 px-4 text-white sm:px-6">
      <p className="text-lg font-semibold">VecindApp Seguro</p>
      <p className="hidden flex-1 text-[13px] sm:block" role="status">
        {online ? '● Conectado' : '● Sin conexión'}
      </p>
      <p className="ml-auto hidden text-sm font-semibold sm:block md:ml-0">
        {account?.scope_label ?? ''}
      </p>
      <button
        type="button"
        disabled
        title="Avisos: pendiente (requiere NTF-LIST/GET, fuera del alcance de este incremento)"
        className="h-11 shrink-0 rounded-xl border border-neutral-200 bg-white px-5 text-sm font-semibold text-brand-700 opacity-50"
      >
        Avisos
      </button>
      {account ? <AccountMenu account={account} onLogout={onLogout} /> : null}
    </header>
  )
}

function AccountMenu({
  account,
  onLogout,
}: {
  account: Account
  onLogout: () => void
}) {
  const [open, setOpen] = useState(false)

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false)
        }}
        className="h-11 rounded-xl border border-neutral-200 bg-white px-5 text-sm font-semibold text-brand-700"
      >
        {account.name} ▾
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-10 mt-1 flex w-40 flex-col rounded-xl border border-neutral-200 bg-white p-1 shadow-md"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onLogout()
            }}
            className="rounded-lg px-3 py-2 text-left text-sm text-neutral-900 hover:bg-neutral-50"
          >
            Cerrar sesión
          </button>
        </div>
      ) : null}
    </div>
  )
}

function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    function handleOnline() {
      setOnline(true)
    }
    function handleOffline() {
      setOnline(false)
    }
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  return online
}
