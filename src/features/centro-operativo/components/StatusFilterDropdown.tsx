import { useEffect, useRef, useState } from 'react'
import { ChevronDownIcon } from '@/shared/components/icons'
import { STATUS_FILTERS, type StatusFilter } from '../eventCatalog'

type StatusFilterDropdownProps = {
  value: StatusFilter
  onChange: (next: StatusFilter) => void
  /** Historial lo rotula "Tipo de alerta"; Centro no necesita la etiqueta. */
  label?: string
}

// Desplegable propio: un <select> nativo no deja redondear sus opciones al
// abrirse (depende del navegador/SO). Botón compacto + panel con las mismas
// píldoras redondeadas que el resto de la interfaz. Lo usan Centro de
// vigilancia (qué conjunto recorren las flechas) e Historial (qué se lista).
export function StatusFilterDropdown({
  value,
  onChange,
  label = 'Tipo de alerta',
}: StatusFilterDropdownProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const current = STATUS_FILTERS.find((option) => option.value === value)

  useEffect(() => {
    if (!open) return
    function handlePointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current?.label ?? ''}`}
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 w-40 items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white px-3 text-left outline-none hover:border-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      >
        <span className="flex min-w-0 flex-col leading-tight">
          <span
            id="status-filter-label"
            className="text-[10px] font-semibold tracking-wide text-neutral-500 uppercase"
          >
            {label}
          </span>
          <span className="truncate text-sm font-semibold text-neutral-900">
            {current?.label}
          </span>
        </span>
        <ChevronDownIcon
          className={`size-4 shrink-0 text-neutral-500 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open ? (
        <div
          role="listbox"
          aria-labelledby="status-filter-label"
          className="absolute top-full z-10 mt-1.5 flex w-40 flex-col gap-1 rounded-xl border border-neutral-200 bg-white p-1.5 shadow-md"
        >
          {STATUS_FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={option.value === value}
              onClick={() => {
                onChange(option.value)
                setOpen(false)
              }}
              className={`h-8 rounded-full px-3 text-left text-sm font-semibold outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 ${
                option.value === value
                  ? 'bg-brand-600 text-white'
                  : 'text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
