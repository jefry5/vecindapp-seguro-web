import { useId, useState } from 'react'
import type { ComponentPropsWithoutRef } from 'react'

type PasswordFieldProps = Omit<
  ComponentPropsWithoutRef<'input'>,
  'id' | 'type'
> & {
  label: string
  error?: string
}

export function PasswordField({
  label,
  error,
  className,
  ...inputProps
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false)
  const id = useId()
  const errorId = `${id}-error`

  return (
    <div className="flex w-full flex-col gap-1">
      <label
        htmlFor={id}
        className="text-[15px] leading-[19px] font-semibold text-midnight-900"
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={`h-[52px] w-full rounded-xl border py-0 pr-[52px] pl-4 text-[15px] text-neutral-900 placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
            error
              ? 'border-danger-600'
              : 'border-neutral-200 hover:border-neutral-500'
          } ${className ?? ''}`}
          {...inputProps}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-pressed={visible}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          className="absolute top-0 right-0 flex size-[44px] items-center justify-center rounded-xl text-neutral-700 outline-none hover:text-neutral-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
        >
          <EyeIcon className="size-5" />
        </button>
      </div>
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="text-[13px] leading-[19px] text-danger-600"
        >
          {error}
        </p>
      ) : null}
    </div>
  )
}

function EyeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M1.71835 10.2901C1.6489 10.103 1.6489 9.89719 1.71835 9.7101C2.39476 8.06998 3.54294 6.66763 5.01732 5.68085C6.4917 4.69406 8.22588 4.16728 10 4.16728C11.7741 4.16728 13.5083 4.69406 14.9827 5.68085C16.4571 6.66763 17.6053 8.06998 18.2817 9.7101C18.3511 9.89719 18.3511 10.103 18.2817 10.2901C17.6053 11.9302 16.4571 13.3326 14.9827 14.3193C13.5083 15.3061 11.7741 15.8329 10 15.8329C8.22588 15.8329 6.4917 15.3061 5.01732 14.3193C3.54294 13.3326 2.39476 11.9302 1.71835 10.2901ZM12.5 10C12.5 11.3807 11.3807 12.5 10 12.5C8.61929 12.5 7.5 11.3807 7.5 10C7.5 8.61929 8.61929 7.5 10 7.5C11.3807 7.5 12.5 8.61929 12.5 10Z"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="currentColor"
      />
    </svg>
  )
}
