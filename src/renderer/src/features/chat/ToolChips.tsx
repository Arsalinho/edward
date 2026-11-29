import { motion } from 'framer-motion'
import { Ban, CheckCircle2, Loader2, ShieldAlert, ShieldX, XCircle } from 'lucide-react'
import type { ToolActivity } from '@shared/types'
import { cn } from '../../lib/utils'

const STYLE: Record<ToolActivity['status'], { icon: React.ReactNode; cls: string }> = {
  running: { icon: <Loader2 size={13} className="animate-spin" />, cls: 'text-info border-[rgb(92_200_255/0.3)] bg-[rgb(92_200_255/0.08)]' },
  awaiting_confirmation: { icon: <ShieldAlert size={13} />, cls: 'text-warning border-[rgb(255_193_77/0.35)] bg-[rgb(255_193_77/0.08)]' },
  success: { icon: <CheckCircle2 size={13} />, cls: 'text-accent border-[rgb(var(--accent-rgb)/0.3)] bg-[rgb(var(--accent-rgb)/0.08)]' },
  error: { icon: <XCircle size={13} />, cls: 'text-danger border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)]' },
  denied: { icon: <ShieldX size={13} />, cls: 'text-danger border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)]' },
  cancelled: { icon: <Ban size={13} />, cls: 'text-faint border-line bg-white/3' }
}

/** Indicadores de las acciones que Eduardo ejecuta durante una respuesta. */
export function ToolChips({ tools }: { tools: ToolActivity[] }) {
  if (!tools.length) return null
  return (
    <div className="mb-2 flex flex-wrap gap-1.5">
      {tools.map((t) => {
        const s = STYLE[t.status]
        return (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className={cn('flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.72rem] font-medium', s.cls)}
            title={t.summary}
          >
            {s.icon}
            <span className="truncate">{t.status === 'awaiting_confirmation' ? `${t.label} · esperando tu permiso` : t.label}</span>
          </motion.div>
        )
      })}
    </div>
  )
}
