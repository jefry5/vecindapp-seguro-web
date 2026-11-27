type IconProps = {
  className?: string
}

/**
 * Set mínimo de iconos de línea (24x24, stroke currentColor), en el mismo
 * estilo que el ojo de PasswordField. Sin librería nueva: una pantalla de
 * vigilancia se apoya en iconos para escanear rápido, no en texto solo.
 */

export function GridIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="3.5"
        y="3.5"
        width="7"
        height="7"
        rx="1.3"
        strokeWidth={1.8}
        stroke="currentColor"
      />
      <rect
        x="13.5"
        y="3.5"
        width="7"
        height="7"
        rx="1.3"
        strokeWidth={1.8}
        stroke="currentColor"
      />
      <rect
        x="3.5"
        y="13.5"
        width="7"
        height="7"
        rx="1.3"
        strokeWidth={1.8}
        stroke="currentColor"
      />
      <rect
        x="13.5"
        y="13.5"
        width="7"
        height="7"
        rx="1.3"
        strokeWidth={1.8}
        stroke="currentColor"
      />
    </svg>
  )
}

export function ArrowRightIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M4 12h16M13 5l7 7-7 7"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="currentColor"
      />
    </svg>
  )
}

export function ShieldIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M12 3L4.5 6v6c0 4.5 3.5 7 7.5 9 4-2 7.5-4.5 7.5-9V6L12 3z"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="currentColor"
      />
    </svg>
  )
}

export function HistoryIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8" strokeWidth={1.8} stroke="currentColor" />
      <path
        d="M12 8v4l3 2"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="currentColor"
      />
    </svg>
  )
}

export function BellIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M6 10a6 6 0 1 1 12 0v4.5l1.5 2.5h-15L6 14.5V10z"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="currentColor"
      />
      <path
        d="M9.5 19a2.5 2.5 0 0 0 5 0"
        strokeWidth={1.8}
        strokeLinecap="round"
        stroke="currentColor"
      />
    </svg>
  )
}

export function CheckCircleIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M8.5 12.5l2.5 2.5 5-5"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="currentColor"
      />
    </svg>
  )
}

export function XCircleIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M9 9l6 6M15 9l-6 6"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="currentColor"
      />
    </svg>
  )
}

export function AlertTriangleIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M12 4.5L21 19.5H3L12 4.5z"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="currentColor"
      />
      <path
        d="M12 10v3.5"
        strokeWidth={1.8}
        strokeLinecap="round"
        stroke="currentColor"
      />
      <circle cx="12" cy="16.3" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function LocationPinIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M12 21s-6.5-5.9-6.5-11A6.5 6.5 0 1 1 18.5 10c0 5.1-6.5 11-6.5 11z"
        strokeWidth={1.8}
        strokeLinejoin="round"
        stroke="currentColor"
      />
      <circle cx="12" cy="10" r="2.2" strokeWidth={1.8} stroke="currentColor" />
    </svg>
  )
}

export function CameraIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"
        strokeWidth={1.8}
        strokeLinejoin="round"
        stroke="currentColor"
      />
      <circle cx="12" cy="13.5" r="3" strokeWidth={1.8} stroke="currentColor" />
    </svg>
  )
}

export function UserIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="3.2" strokeWidth={1.8} stroke="currentColor" />
      <path
        d="M5 20c0-3.3 3.1-6 7-6s7 2.7 7 6"
        strokeWidth={1.8}
        strokeLinecap="round"
        stroke="currentColor"
      />
    </svg>
  )
}

export function ChevronDownIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M6 9l6 6 6-6"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="currentColor"
      />
    </svg>
  )
}

export function SearchIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="6.5" strokeWidth={1.8} stroke="currentColor" />
      <path
        d="M20 20l-4.3-4.3"
        strokeWidth={1.8}
        strokeLinecap="round"
        stroke="currentColor"
      />
    </svg>
  )
}

export function MenuIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M4 6h16M4 12h16M4 18h16"
        strokeWidth={1.8}
        strokeLinecap="round"
        stroke="currentColor"
      />
    </svg>
  )
}

export function CloseIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M6 6l12 12M18 6L6 18"
        strokeWidth={1.8}
        strokeLinecap="round"
        stroke="currentColor"
      />
    </svg>
  )
}

export function RefreshIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M4 11a8 8 0 0 1 14-5.3M20 13a8 8 0 0 1-14 5.3"
        strokeWidth={1.8}
        strokeLinecap="round"
        stroke="currentColor"
      />
      <path
        d="M18 3v4h-4M6 21v-4h4"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="currentColor"
      />
    </svg>
  )
}
