import { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Ban, CheckCircle2, CircleDashed, Clock, ShieldX, Trash2, X, XCircle } from 'lucide-react'
import type { ActionLogEntry } from '@shared/types'
import { api, errorMessage } from '../../lib/api'
import { relativeTime } from '../../lib/utils'
import { usePermissions } from '../../stores/permissionStore'
import { useUi } from '../../stores/uiStore'
import { notify } from '../../stores/notificationStore'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/Feedback'
import { CATEGORY_LABEL } from './PermissionDialog'

const STATUS_ICON: Record<ActionLogEntry['status'], React.ReactNode> = {
  pending: <Clock size={15} className="text-warning" />,
  approved: <CircleDashed size={15} className="animate-spin text-info" />,
  executed: <CheckCircle2 size={15} className="text-accent" />,
  failed: <XCircle size={15} className="text-danger" />,
  denied: <ShieldX size={15} className="text-danger" />,
  cancelled: <Ban size={15} className="text-faint" />
}

const STATUS_LABEL: Record<ActionLogEntry['status'], string> = {
  pending: 'Pendiente',
  approved: 'En curso',
  executed: 'Hecho',
  failed: 'Falló',
  denied: 'Denegado',
  cancelled: 'Cancelado'
}

const ORIGIN_LABEL = { assistant: 'Eduardo (IA)', user: 'Tú', command: 'Orden directa' }

export function ActionLogList({ entries, compact }: { entries: ActionLogEntry[]; compact?: boolean }) {
  if (!entries.length) {
    return <EmptyState icon={<Clock size={22} />} title="Sin actividad todavía" description="Aquí verás cada acción que Eduardo realice en tu PC." />
  }
  return (
    <ul className="flex flex-col gap-1.5">
      {entries.map((e) => (
        <li key={e.id} className="flex items-start gap-3 rounded-xl border border-line bg-[rgb(var(--surface-rgb)/0.45)] px-3 py-2.5">
          <div className="mt-0.5">{STATUS_ICON[e.status]}</div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-fg">{CATEGORY_LABEL[e.category] ?? e.category}</span>
              <span className="text-faint">· {STATUS_LABEL[e.status]}</span>
              <span className="ml-auto shrink-0 text-faint">{relativeTime(e.createdAt)}</span>
            </div>
            <div className="selectable mt-0.5 truncate text-xs text-muted" title={e.target}>
              {e.target}
            </div>
            {!compact && (
              <div className="mt-0.5 text-[0.68rem] text-faint">
                {ORIGIN_LABEL[e.origin]}
                {e.detail ? ` · ${e.detail}` : ''}
              </div>
            )}
          </div>
          {(e.status === 'pending' || e.status === 'approved') && (
            <Button size="sm" variant="ghost" onClick={() => void api.permissions.cancelAction(e.id)} title="Cancelar operación">
              Cancelar
            </Button>
          )}
        </li>
      ))}
    </ul>
  )
}

/** Panel lateral con el registro de acciones y las solicitudes pendientes. */
export function ActivityCenter() {
  const open = useUi((s) => s.activityOpen)
  const close = () => useUi.getState().setActivity(false)
  const log = usePermissions((s) => s.log)

  useEffect(() => {
    if (!open) return
    void api.permissions
      .log()
      .then((l) => usePermissions.getState().setLog(l))
      .catch((err) => notify('error', 'No se pudo cargar la actividad', errorMessage(err)))
  }, [open])

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ x: 420, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 420, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 36 }}
          className="glass-strong no-drag fixed top-14 right-3 bottom-3 z-40 flex w-[400px] flex-col rounded-3xl"
          data-testid="activity-center"
        >
          <div className="flex items-center justify-between px-5 pt-4 pb-3">
            <div>
              <div className="font-display text-base font-semibold">Actividad</div>
              <div className="text-xs text-muted">Registro de acciones de Eduardo en tu PC</div>
            </div>
            <div className="flex gap-1">
              <Button
                size="icon-sm"
                variant="ghost"
                title="Vaciar registro"
                onClick={async () => {
                  await api.permissions.clearLog()
                  usePermissions.getState().setLog([])
                }}
              >
                <Trash2 size={15} />
              </Button>
              <Button size="icon-sm" variant="ghost" onClick={close} aria-label="Cerrar">
                <X size={16} />
              </Button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto px-4 pb-4">
            <ActionLogList entries={log} />
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
