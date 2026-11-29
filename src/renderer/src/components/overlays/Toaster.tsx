import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { useNotifications } from '../../stores/notificationStore'
import { cn } from '../../lib/utils'

const ICONS = {
  info: <Info size={17} className="text-info" />,
  success: <CheckCircle2 size={17} className="text-accent" />,
  warning: <AlertTriangle size={17} className="text-warning" />,
  error: <XCircle size={17} className="text-danger" />
}

export function Toaster() {
  const { items, dismiss } = useNotifications()
  return (
    <div className="pointer-events-none fixed right-5 bottom-5 z-[60] flex w-[360px] flex-col gap-2.5" aria-live="polite">
      <AnimatePresence initial={false}>
        {items.map((n) => (
          <motion.div
            key={n.id}
            layout
            initial={{ opacity: 0, x: 40, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className={cn('glass-strong pointer-events-auto flex items-start gap-3 rounded-2xl px-4 py-3')}
            role={n.kind === 'error' ? 'alert' : 'status'}
          >
            <div className="mt-0.5">{ICONS[n.kind]}</div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{n.title}</div>
              {n.body && <div className="mt-0.5 text-xs leading-relaxed text-muted">{n.body}</div>}
            </div>
            <button onClick={() => dismiss(n.id)} className="text-faint hover:text-fg" aria-label="Cerrar notificación">
              <X size={14} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
