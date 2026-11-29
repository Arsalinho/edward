import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cn } from '../../lib/utils'
import { Spinner } from './Feedback'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
type Size = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: ReactNode
}

const variants: Record<Variant, string> = {
  primary:
    'bg-accent text-[#03130c] font-semibold shadow-[0_8px_30px_-8px_rgb(var(--accent-rgb)/0.7)] hover:brightness-110 active:brightness-95',
  secondary: 'bg-surface-2 text-fg border border-line hover:border-line-strong hover:bg-[rgb(var(--accent-rgb)/0.08)]',
  ghost: 'text-muted hover:text-fg hover:bg-[rgb(var(--border-rgb)/0.06)]',
  danger: 'bg-[color-mix(in_srgb,var(--danger)_16%,transparent)] text-danger border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] hover:bg-[color-mix(in_srgb,var(--danger)_26%,transparent)]',
  outline: 'border border-[rgb(var(--accent-rgb)/0.45)] text-accent hover:bg-[rgb(var(--accent-rgb)/0.1)]'
}

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[0.8rem] gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-6 text-[0.95rem] gap-2.5 rounded-2xl',
  icon: 'h-10 w-10 rounded-xl',
  'icon-sm': 'h-8 w-8 rounded-lg'
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, icon, className, children, disabled, ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      className={cn(
        'no-drag inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all duration-200 select-none',
        'disabled:pointer-events-none disabled:opacity-45',
        variants[variant],
        sizes[size],
        className
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Spinner size={size === 'sm' || size === 'icon-sm' ? 14 : 16} /> : icon}
      {children}
    </button>
  )
})
