import { Link } from 'react-router'
import type { ComponentPropsWithoutRef } from 'react'

type LinkButtonProps = ComponentPropsWithoutRef<typeof Link> & {
  variant?: 'primary' | 'secondary'
}

export function LinkButton({
  variant = 'primary',
  className,
  ...props
}: LinkButtonProps) {
  const variantClassName =
    variant === 'primary'
      ? 'border-brand-600 bg-brand-600 text-neutral-0 shadow-sm hover:bg-brand-700 hover:border-brand-700 active:bg-brand-900'
      : 'border-neutral-50 bg-neutral-50 text-neutral-700 hover:border-neutral-200 hover:bg-neutral-200/60 active:bg-neutral-200'

  return (
    <Link
      className={`flex h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-5 text-sm font-semibold outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${variantClassName} ${className ?? ''}`}
      {...props}
    />
  )
}
