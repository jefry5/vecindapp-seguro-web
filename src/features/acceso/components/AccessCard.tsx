import type { ReactNode } from 'react'

type AccessCardProps = {
  children: ReactNode
}

/**
 * Contenedor común del recorrido de acceso (Figma: Access / Surface,
 * Access / Scroll, Access / Form). Centrado vertical y horizontalmente a
 * partir de `sm`; en móvil ocupa el ancho y se desplaza desde arriba.
 */
export function AccessCard({ children }: AccessCardProps) {
  return (
    <div className="flex min-h-svh w-full flex-col items-center bg-neutral-50 p-4 sm:justify-center sm:p-8">
      <div className="flex w-full max-w-[358px] flex-col overflow-y-auto sm:max-w-[480px]">
        <div className="flex w-full flex-col rounded-xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-7">
          {children}
        </div>
      </div>
    </div>
  )
}
