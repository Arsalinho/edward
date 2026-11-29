import type { ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { cn } from '../../lib/utils'

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <span
      role="status"
      aria-label="Cargando"
      className={cn('inline-block animate-spin rounded-full border-2 border-[rgb(var(--accent-rgb)/0.2)] border-t-accent', className)}
      style={{ width: size, height: size }}
    />
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} />
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className
}: {
  icon?: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 px-6 py-12 text-center', className)}>
      {icon && (
        <div className="grid h-14 w-14 place-items-center rounded-2xl border border-line bg-[rgb(var(--accent-rgb)/0.07)] text-accent">
          {icon}
        </div>
      )}
      <div className="font-display text-base font-semibold">{title}</div>
      {description && <div className="max-w-sm text-sm text-muted">{description}</div>}
      {action}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] p-4 text-sm">
      <AlertTriangle size={18} className="mt-0.5 shrink-0 text-danger" />
      <div className="flex-1 text-fg/90">{message}</div>
      {onRetry && (
        <button onClick={onRetry} className="flex items-center gap-1 text-xs text-muted hover:text-fg">
          <RefreshCw size={13} /> Reintentar
        </button>
      )}
    </div>
  )
}

type Tone = 'accent' | 'muted' | 'danger' | 'warning' | 'info'

export function Badge({ tone = 'muted', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  const tones: Record<Tone, string> = {
    accent: 'text-accent bg-[rgb(var(--accent-rgb)/0.12)] border-[rgb(var(--accent-rgb)/0.3)]',
    muted: 'text-muted bg-[rgb(var(--border-rgb)/0.05)] border-line',
    danger: 'text-danger bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] border-[color-mix(in_srgb,var(--danger)_30%,transparent)]',
    warning: 'text-warning bg-[color-mix(in_srgb,var(--warning)_12%,transparent)] border-[color-mix(in_srgb,var(--warning)_30%,transparent)]',
    info: 'text-info bg-[color-mix(in_srgb,var(--info)_12%,transparent)] border-[color-mix(in_srgb,var(--info)_30%,transparent)]'
  }
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.7rem] font-medium', tones[tone], className)}>
      {children}
    </span>
  )
}

export function StatusDot({ active, className }: { active: boolean; className?: string }) {
  return (
    <span className={cn('relative inline-flex h-2.5 w-2.5', className)}>
      {active && <span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-60" />}
      <span className={cn('relative inline-flex h-2.5 w-2.5 rounded-full', active ? 'bg-accent' : 'bg-faint')} />
    </span>
  )
}
