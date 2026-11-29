import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/utils'

export function Panel({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('glass rounded-3xl', className)} {...rest}>
      {children}
    </div>
  )
}

export function PanelHeader({
  icon,
  title,
  subtitle,
  actions,
  className
}: {
  icon?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-center gap-3 px-5 pt-4 pb-3', className)}>
      {icon && <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[rgb(var(--accent-rgb)/0.1)] text-accent">{icon}</div>}
      <div className="min-w-0 flex-1">
        <div className="truncate font-display text-[0.95rem] font-semibold">{title}</div>
        {subtitle && <div className="truncate text-xs text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </div>
  )
}

export function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
  eyebrow?: string
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-5">
      <div>
        {eyebrow && <div className="mb-1 text-[0.7rem] font-semibold tracking-[0.22em] text-accent uppercase">{eyebrow}</div>}
        <h1 className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}
