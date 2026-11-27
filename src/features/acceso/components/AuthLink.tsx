import { Link } from 'react-router'
import type { ComponentPropsWithoutRef } from 'react'

type AuthLinkProps = ComponentPropsWithoutRef<typeof Link>

export function AuthLink({ className, ...props }: AuthLinkProps) {
  return (
    <Link
      className={`flex h-[44px] items-center justify-center rounded-xl text-sm font-semibold text-brand-600 outline-none hover:text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${className ?? ''}`}
      {...props}
    />
  )
}
