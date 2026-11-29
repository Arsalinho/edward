import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { api, errorMessage } from '../../lib/api'
import { usePermissions } from '../../stores/permissionStore'
import { notify } from '../../stores/notificationStore'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

const CATEGORY_LABEL: Record<string, string> = {
  launch_app: 'Abrir aplicación',
  close_app: 'Cerrar aplicación',
  open_folder: 'Abrir carpeta',
  open_file: 'Abrir archivo',
  open_url: 'Abrir web',
  search_files: 'Buscar archivos',
  system_info: 'Información del sistema',
  window_control: 'Control de ventanas',
  media_control: 'Control multimedia',
  spotify: 'Spotify',
  youtube: 'YouTube',
  editor: 'Editor',
  memory_write: 'Memoria'
}

export { CATEGORY_LABEL }

/** Diálogo de confirmación de acciones solicitadas por Eduardo. */
export function PermissionDialog() {
  const queue = usePermissions((s) => s.queue)
  const current = queue[0]
  const [remaining, setRemaining] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!current) return
    const tick = () => setRemaining(Math.max(0, Math.round((current.expiresAt - Date.now()) / 1000)))
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [current])

  const respond = async (decision: 'allow_once' | 'allow_always' | 'deny') => {
    if (!current) return
    setBusy(true)
    try {
      await api.permissions.respond(current.id, decision)
      usePermissions.getState().resolve(current.id)
    } catch (err) {
      notify('error', 'No se pudo responder', errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={!!current} onClose={() => void respond('deny')} title={null} className="max-w-md">
      {current && (
        <div data-testid="permission-dialog">
          <div className="flex items-start gap-4">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[rgb(var(--accent-rgb)/0.14)] text-accent">
              <ShieldCheck size={24} />
            </div>
            <div className="min-w-0">
              <div className="text-[0.68rem] font-semibold tracking-[0.18em] text-accent uppercase">{CATEGORY_LABEL[current.category]}</div>
              <div className="mt-1 font-display text-lg font-semibold">{current.title}</div>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{current.description}</p>
            </div>
          </div>
          {current.target && (
            <div className="selectable mt-4 rounded-xl border border-line bg-black/25 px-3.5 py-2.5 font-mono text-xs break-all text-fg/85">{current.target}</div>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            <span className="mr-auto text-xs text-faint">Se rechaza en {remaining} s</span>
            <Button variant="ghost" onClick={() => void respond('deny')} disabled={busy} data-testid="permission-deny">
              Rechazar
            </Button>
            {current.allowRemember && (
              <Button variant="secondary" onClick={() => void respond('allow_always')} disabled={busy}>
                Permitir siempre
              </Button>
            )}
            <Button variant="primary" onClick={() => void respond('allow_once')} disabled={busy} data-testid="permission-allow" autoFocus>
              Permitir
            </Button>
          </div>
          {queue.length > 1 && <div className="mt-3 text-right text-xs text-faint">{queue.length - 1} solicitudes más en espera</div>}
        </div>
      )}
    </Modal>
  )
}
