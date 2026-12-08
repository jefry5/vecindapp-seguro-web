import { useId } from 'react'
import type { ComponentPropsWithoutRef } from 'react'

type TextFieldProps = Omit<ComponentPropsWithoutRef<'input'>, 'id'> & {
  label: string
  error?: string
}

export function TextField({
  label,
  error,
  className,
  ...inputProps
}: TextFieldProps) {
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
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={`h-[52px] w-full rounded-xl border px-4 text-[15px] text-neutral-900 placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
          error
            ? 'border-danger-600'
            : 'border-neutral-200 hover:border-neutral-500'
        } ${className ?? ''}`}
        {...inputProps}
      />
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
