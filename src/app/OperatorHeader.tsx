import type { Account } from '@/shared/api/types'

type OperatorHeaderProps = {
  account: Account | null
  online: boolean
  onOpenAccount: () => void
  onOpenAvisos: () => void
}

/** Figma: App bar (538:905 desktop, 538:18631 móvil, 538:1743 historial). */
export function OperatorHeader({
  account,
  online,
  onOpenAccount,
  onOpenAvisos,
}: OperatorHeaderProps) {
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
        onClick={onOpenAvisos}
        className="h-11 shrink-0 rounded-xl border border-neutral-200 bg-white px-5 text-sm font-semibold text-brand-700"
      >
        Avisos
      </button>
      {account ? (
        <button
          type="button"
          onClick={onOpenAccount}
          className="h-11 shrink-0 rounded-xl border border-neutral-200 bg-white px-5 text-sm font-semibold text-brand-700"
        >
          {account.name} ▾
        </button>
      ) : null}
    </header>
  )
}
