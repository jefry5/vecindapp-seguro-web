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
      ? 'border-brand-600 bg-brand-600 text-neutral-0 shadow-sm hover:bg-brand-700 hover:border-brand-700 active:bg-brand-900'
      : variant === 'secondary'
        ? 'border-neutral-50 bg-neutral-50 text-neutral-700 hover:border-neutral-200 hover:bg-neutral-200/60 active:bg-neutral-200'
        : 'border-transparent bg-transparent text-brand-600 hover:text-brand-700 hover:underline'

  return (
    <button
      type={type}
      className={`flex h-[44px] items-center justify-center gap-2 rounded-xl border px-5 text-sm font-semibold outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none ${
        fullWidth ? 'w-full' : ''
      } ${variantClassName} ${className ?? ''}`}
      {...props}
    />
  )
}
