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
      ? 'border-brand-600 bg-brand-600 text-neutral-0'
      : 'border-neutral-50 bg-neutral-50 text-neutral-700'

  return (
    <Link
      className={`flex h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-5 text-sm font-semibold ${variantClassName} ${className ?? ''}`}
      {...props}
    />
  )
}
