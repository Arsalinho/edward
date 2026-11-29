import { useEffect, useState } from 'react'
import { AppWindow, Eye, Minimize2, RefreshCw, XSquare } from 'lucide-react'
import type { OpenWindowInfo } from '@shared/types'
import { api, errorMessage } from '../../lib/api'
import { notify } from '../../stores/notificationStore'
import { Button } from '../../components/ui/Button'
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback'
import { Modal } from '../../components/ui/Modal'

/** Ventanas abiertas: traer al frente, minimizar o pedir el cierre (con confirmación). */
export function WindowsPanel() {
  const [wins, setWins] = useState<OpenWindowInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [closing, setClosing] = useState<OpenWindowInfo | null>(null)

  const load = () =>
    api.system.windows
      .list()
      .then((w) => {
        setWins(w)
        setError(null)
      })
      .catch((err) => setError(errorMessage(err)))

  useEffect(() => {
    void load()
    const id = window.setInterval(load, 6000)
    return () => window.clearInterval(id)
  }, [])

  const act = async (fn: () => Promise<void>) => {
    try {
      await fn()
      window.setTimeout(load, 500)
    } catch (err) {
      notify('error', 'No se pudo controlar la ventana', errorMessage(err))
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center pb-4">
        <div className="text-sm text-muted">{wins ? `${wins.length} ventanas abiertas` : 'Cargando…'}</div>
        <Button className="ml-auto" icon={<RefreshCw size={15} />} onClick={() => void load()}>
          Actualizar
        </Button>
      </div>
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {!wins && !error && Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="mb-2 h-14" />)}
        {wins && !wins.length && <EmptyState icon={<AppWindow size={22} />} title="No hay otras ventanas abiertas" />}
        {wins?.map((w) => (
          <div key={w.pid} className="group mb-1.5 flex items-center gap-3 rounded-xl border border-line bg-[rgb(var(--surface-rgb)/0.45)] px-4 py-3">
            <AppWindow size={17} className="shrink-0 text-accent" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{w.title}</div>
              <div className="text-xs text-faint">
                {w.processName} · PID {w.pid}
              </div>
            </div>
            <div className="flex gap-1 opacity-60 group-hover:opacity-100">
              <Button size="sm" variant="ghost" icon={<Eye size={14} />} onClick={() => void act(() => api.system.windows.focus(w.pid))}>
                Mostrar
              </Button>
              <Button size="sm" variant="ghost" icon={<Minimize2 size={14} />} onClick={() => void act(() => api.system.windows.minimize(w.pid))}>
                Minimizar
              </Button>
              <Button size="sm" variant="ghost" icon={<XSquare size={14} />} onClick={() => setClosing(w)}>
                Cerrar
              </Button>
            </div>
          </div>
        ))}
      </div>
      <Modal
        open={!!closing}
        onClose={() => setClosing(null)}
        title={`¿Cerrar ${closing?.processName}?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setClosing(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (closing) void act(() => api.system.windows.close(closing.pid))
                setClosing(null)
              }}
            >
              Cerrar ventana
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">Se pedirá a la aplicación que cierre "{closing?.title}". Si hay cambios sin guardar, la propia aplicación te preguntará.</p>
      </Modal>
    </div>
  )
}
