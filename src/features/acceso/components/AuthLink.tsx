import { Link } from 'react-router'
import type { ComponentPropsWithoutRef } from 'react'

type AuthLinkProps = ComponentPropsWithoutRef<typeof Link>

export function AuthLink({ className, ...props }: AuthLinkProps) {
  return (
    <Link
      className={`flex h-[44px] items-center justify-center text-sm font-semibold text-brand-600 hover:underline ${className ?? ''}`}
      {...props}
    />
  )
}
