import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Activity, AppWindow, FolderSearch, LayoutGrid, Monitor, Pause, SkipBack, SkipForward, Volume1, Volume2, VolumeX } from 'lucide-react'
import type { MediaKey } from '@shared/types'
import { api, errorMessage } from '../../lib/api'
import { cn } from '../../lib/utils'
import { notify } from '../../stores/notificationStore'
import { usePermissions } from '../../stores/permissionStore'
import { PageHeader } from '../../components/ui/Panel'
import { Button } from '../../components/ui/Button'
import { ActionLogList } from '../../components/overlays/ActivityCenter'
import { AppsPanel } from './AppsPanel'
import { FilesPanel } from './FilesPanel'
import { WindowsPanel } from './WindowsPanel'
import { MachinePanel } from './MachinePanel'

const TABS = [
  { id: 'apps', label: 'Aplicaciones', icon: LayoutGrid },
  { id: 'files', label: 'Archivos', icon: FolderSearch },
  { id: 'windows', label: 'Ventanas', icon: AppWindow },
  { id: 'machine', label: 'Equipo', icon: Monitor },
  { id: 'log', label: 'Registro', icon: Activity }
] as const

type Tab = (typeof TABS)[number]['id']

const MEDIA: { key: MediaKey; icon: React.ReactNode; label: string }[] = [
  { key: 'previous', icon: <SkipBack size={15} />, label: 'Anterior' },
  { key: 'play_pause', icon: <Pause size={15} />, label: 'Reproducir/pausar' },
  { key: 'next', icon: <SkipForward size={15} />, label: 'Siguiente' },
  { key: 'volume_down', icon: <Volume1 size={15} />, label: 'Bajar volumen' },
  { key: 'volume_up', icon: <Volume2 size={15} />, label: 'Subir volumen' },
  { key: 'mute', icon: <VolumeX size={15} />, label: 'Silenciar' }
]

function LogPanel() {
  const log = usePermissions((s) => s.log)
  useEffect(() => {
    void api.permissions.log().then((l) => usePermissions.getState().setLog(l))
  }, [])
  return (
    <div className="h-full overflow-y-auto pr-1">
      <ActionLogList entries={log} />
    </div>
  )
}

export default function SystemPage() {
  const [tab, setTab] = useState<Tab>('apps')

  useEffect(() => {
    const onSearch = () => setTab('files')
    window.addEventListener('edward:file-search', onSearch)
    return () => window.removeEventListener('edward:file-search', onSearch)
  }, [])

  return (
    <div className="flex h-full flex-col px-8 pt-6 pb-6">
      <PageHeader
        eyebrow="Integración con Windows"
        title="Sistema"
        subtitle="Aplicaciones detectadas, archivos, ventanas y permisos. Eduardo sólo usa herramientas validadas."
        actions={
          <div className="glass flex items-center gap-0.5 rounded-2xl p-1" title="Teclas multimedia del sistema">
            {MEDIA.map((m) => (
              <Button
                key={m.key}
                size="icon-sm"
                variant="ghost"
                title={m.label}
                onClick={() => void api.system.mediaKey(m.key).catch((err) => notify('error', 'Tecla multimedia', errorMessage(err)))}
              >
                {m.icon}
              </Button>
            ))}
          </div>
        }
      />
      <div className="mb-4 flex gap-1 border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            data-testid={`system-tab-${t.id}`}
            className={cn('relative flex items-center gap-2 px-4 py-2.5 text-sm transition-colors', tab === t.id ? 'text-fg' : 'text-muted hover:text-fg')}
          >
            <t.icon size={15} className={cn(tab === t.id && 'text-accent')} />
            {t.label}
            {tab === t.id && <motion.span layoutId="system-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" />}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {tab === 'apps' && <AppsPanel />}
        {tab === 'files' && <FilesPanel />}
        {tab === 'windows' && <WindowsPanel />}
        {tab === 'machine' && <MachinePanel />}
        {tab === 'log' && <LogPanel />}
      </div>
    </div>
  )
}
