import { NavLink } from 'react-router'
import type { ReactNode } from 'react'
import { GridIcon, HistoryIcon, ShieldIcon } from '@/shared/components/icons'

type SidebarProps = {
  /** Cierra el panel deslizable en móvil al elegir una vista. */
  onNavigate?: () => void
  className?: string
}

/**
 * Navegación persistente (antes vivía oculta como una pestaña de filtro).
 * Estructura y paleta de referencia: panel de administración con barra
 * lateral azul marino, agrupada por sección ("OPERACIÓN").
 */
export function Sidebar({ onNavigate, className }: SidebarProps) {
  return (
    <nav
      aria-label="Navegación principal"
      className={`flex h-full w-64 shrink-0 flex-col gap-6 bg-brand-900 p-4 text-white ${className ?? ''}`}
    >
      <div className="flex items-center gap-2 px-2 py-1">
        <ShieldIcon className="size-7 shrink-0 text-white" />
        <p className="text-lg leading-tight font-semibold tracking-tight">
          VecindApp
          <br />
          Seguro
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="px-2 text-[11px] font-semibold tracking-wide text-white/50">
          OPERACIÓN
        </p>
        <SidebarLink
          to="/tablero"
          icon={<GridIcon className="size-5" />}
          onClick={onNavigate}
        >
          Tablero
        </SidebarLink>
        <SidebarLink
          to="/centro"
          icon={<ShieldIcon className="size-5" />}
          onClick={onNavigate}
        >
          Centro de vigilancia
        </SidebarLink>
        <SidebarLink
          to="/historial"
          icon={<HistoryIcon className="size-5" />}
          onClick={onNavigate}
        >
          Historial
        </SidebarLink>
      </div>
    </nav>
  )
}

function SidebarLink({
  to,
  icon,
  onClick,
  children,
}: {
  to: string
  icon: ReactNode
  onClick?: () => void
  children: ReactNode
}) {
  return (
    <NavLink
      to={to}
      onClick={onClick}
      className={({ isActive }) =>
        `flex items-center gap-3 rounded-lg border-l-4 py-2.5 pr-3 pl-2.5 text-sm font-semibold outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
          isActive
            ? 'border-l-brand-600 bg-white/10 text-white'
            : 'border-l-transparent text-white/70 hover:bg-white/5 hover:text-white'
        }`
      }
    >
      {icon}
      {children}
    </NavLink>
  )
}
