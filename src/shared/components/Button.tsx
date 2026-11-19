import type { ComponentPropsWithoutRef } from 'react'

type ButtonProps = ComponentPropsWithoutRef<'button'> & {
  variant?: 'primary' | 'secondary' | 'link'
  fullWidth?: boolean
}

/** Figma: "Button" (37:23) / "Web / Decision button" (671:2315). Usado por acceso y cuenta. */
export function Button({
  variant = 'primary',
  fullWidth = true,
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  const variantClassName =
    variant === 'primary'
      ? 'border-brand-600 bg-brand-600 text-neutral-0'
      : variant === 'secondary'
        ? 'border-neutral-50 bg-neutral-50 text-neutral-700'
        : 'border-transparent bg-transparent text-brand-600'

  return (
    <button
      type={type}
      className={`flex h-[44px] items-center justify-center gap-2 rounded-xl border px-5 text-sm font-semibold ${
        fullWidth ? 'w-full' : ''
      } ${variantClassName} ${className ?? ''}`}
      {...props}
    />
  )
}
