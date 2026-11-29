import { useEffect, useMemo, useState } from 'react'
import { AppWindow, Ban, Check, Clock, Plus, RefreshCw, Rocket, Search, Tag, Trash2 } from 'lucide-react'
import type { AppEntry, AppStatus } from '@shared/types'
import { normalizeText } from '@shared/text'
import { api, errorMessage, isMac } from '../../lib/api'
import { cn } from '../../lib/utils'
import { notify } from '../../stores/notificationStore'
import { Button } from '../../components/ui/Button'
import { Input, Segmented } from '../../components/ui/Field'
import { Badge, EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback'
import { Modal } from '../../components/ui/Modal'

const STATUS_BADGE: Record<AppStatus, React.ReactNode> = {
  authorized: (
    <Badge tone="accent">
      <Check size={10} /> Autorizada
    </Badge>
  ),
  pending: (
    <Badge tone="warning">
      <Clock size={10} /> Pendiente
    </Badge>
  ),
  blocked: (
    <Badge tone="danger">
      <Ban size={10} /> Bloqueada
    </Badge>
  )
}

/** Registro de aplicaciones detectadas en Windows con su estado de autorización. */
export function AppsPanel() {
  const [apps, setApps] = useState<AppEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | AppStatus>('all')
  const [scanning, setScanning] = useState(false)
  const [aliasApp, setAliasApp] = useState<AppEntry | null>(null)
  const [aliasText, setAliasText] = useState('')

  const load = () =>
    api.system.apps
      .list()
      .then((a) => {
        setApps(a)
        setError(null)
      })
      .catch((err) => setError(errorMessage(err)))

  useEffect(() => {
    void load()
    return api.on('evt:apps-changed', setApps)
  }, [])

  const filtered = useMemo(() => {
    const q = normalizeText(query)
    return (apps ?? []).filter((a) => (filter === 'all' || a.status === filter) && (!q || normalizeText(a.name).includes(q) || a.aliases.some((x) => normalizeText(x).includes(q))))
  }, [apps, query, filter])

  const counts = useMemo(() => {
    const c = { authorized: 0, pending: 0, blocked: 0 }
    for (const a of apps ?? []) c[a.status]++
    return c
  }, [apps])

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn()
      if (ok) notify('success', ok)
    } catch (err) {
      notify('error', 'No se pudo completar', errorMessage(err))
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-3 pb-4">
        <div className="w-72">
          <Input icon={<Search size={15} />} placeholder="Buscar aplicación…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <Segmented<'all' | AppStatus>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `Todas (${apps?.length ?? 0})` },
            { value: 'authorized', label: `Autorizadas (${counts.authorized})` },
            { value: 'pending', label: `Pendientes (${counts.pending})` },
            { value: 'blocked', label: `Bloqueadas (${counts.blocked})` }
          ]}
        />
        <div className="ml-auto flex gap-2">
          <Button
            icon={<RefreshCw size={15} className={cn(scanning && 'animate-spin')} />}
            disabled={scanning}
            onClick={async () => {
              setScanning(true)
              await run(async () => setApps(await api.system.apps.rescan()), 'Aplicaciones actualizadas')
              setScanning(false)
            }}
          >
            Volver a detectar
          </Button>
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => void run(async () => {
            const app = await api.system.apps.addManual()
            if (app) notify('success', `${app.name} añadida y autorizada`)
          })}>
            Añadir manualmente
          </Button>
        </div>
      </div>
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      <div className="min-h-0 flex-1 overflow-y-auto pr-1" data-testid="apps-list">
        {!apps && !error && (
          <div className="grid grid-cols-2 gap-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        )}
        {apps && !filtered.length && <EmptyState icon={<AppWindow size={22} />} title="No hay aplicaciones con ese filtro" />}
        <div className="grid grid-cols-1 gap-2 xl:grid-cols-2">
          {filtered.map((a) => (
            <div key={a.id} className="group flex items-center gap-3 rounded-2xl border border-line bg-[rgb(var(--surface-rgb)/0.45)] px-4 py-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[rgb(var(--accent-rgb)/0.08)] text-accent">
                <AppWindow size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium">{a.name}</span>
                  {STATUS_BADGE[a.status]}
                </div>
                <div className="truncate text-xs text-faint" title={a.launchTarget}>
                  {a.source === 'manual' ? 'Añadida manualmente' : isMac ? 'Aplicaciones' : 'Menú Inicio'}
                  {a.aliases.length ? ` · alias: ${a.aliases.join(', ')}` : ''}
                  {a.launchCount ? ` · abierta ${a.launchCount} ${a.launchCount === 1 ? 'vez' : 'veces'}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-1 opacity-70 transition group-hover:opacity-100">
                <Button size="icon-sm" variant="ghost" title="Abrir" onClick={() => void run(() => api.system.apps.launch(a.id), `Abriendo ${a.name}`)} disabled={a.status === 'blocked'}>
                  <Rocket size={15} />
                </Button>
                {a.status !== 'authorized' && (
                  <Button size="icon-sm" variant="ghost" title="Autorizar" onClick={() => void run(() => api.system.apps.setStatus(a.id, 'authorized'))}>
                    <Check size={15} />
                  </Button>
                )}
                {a.status !== 'blocked' && (
                  <Button size="icon-sm" variant="ghost" title="Bloquear" onClick={() => void run(() => api.system.apps.setStatus(a.id, 'blocked'))}>
                    <Ban size={15} />
                  </Button>
                )}
                {a.status === 'blocked' && (
                  <Button size="icon-sm" variant="ghost" title="Marcar como pendiente" onClick={() => void run(() => api.system.apps.setStatus(a.id, 'pending'))}>
                    <Clock size={15} />
                  </Button>
                )}
                <Button
                  size="icon-sm"
                  variant="ghost"
                  title="Alias (nombres alternativos para pedírsela a Eduardo)"
                  onClick={() => {
                    setAliasApp(a)
                    setAliasText(a.aliases.join(', '))
                  }}
                >
                  <Tag size={15} />
                </Button>
                {a.source === 'manual' && (
                  <Button size="icon-sm" variant="ghost" title="Quitar" onClick={() => void run(() => api.system.apps.remove(a.id), `${a.name} eliminada del registro`)}>
                    <Trash2 size={15} />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
      <Modal
        open={!!aliasApp}
        onClose={() => setAliasApp(null)}
        title={`Alias de ${aliasApp?.name ?? ''}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAliasApp(null)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!aliasApp) return
                const list = aliasText.split(',').map((s) => s.trim()).filter(Boolean)
                void run(() => api.system.apps.setAliases(aliasApp.id, list), 'Alias guardados')
                setAliasApp(null)
              }}
            >
              Guardar
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-muted">Nombres con los que podrás pedírsela a Eduardo, separados por comas. Ej.: "mi juego, el launcher".</p>
        <Input autoFocus value={aliasText} onChange={(e) => setAliasText(e.target.value)} placeholder="alias 1, alias 2" />
      </Modal>
    </div>
  )
}
