import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  Cpu,
  Download,
  FileText,
  FolderSearch,
  MemoryStick,
  MessageCircle,
  Mic,
  Music2,
  Send,
  Sparkles
} from 'lucide-react'
import type { SystemInfo } from '@shared/types'
import { formatBytes } from '@shared/text'
import { api, errorMessage } from '../../lib/api'
import { greeting, relativeTime } from '../../lib/utils'
import { useChat } from '../../stores/chatStore'
import { useSettings } from '../../stores/settingsStore'
import { useUi } from '../../stores/uiStore'
import { notify } from '../../stores/notificationStore'
import { useAssistant, effectiveActivity } from '../../stores/assistantStore'
import { AvatarCanvas } from '../avatar/AvatarCanvas'
import { voice } from '../voice/voiceController'
import { NowPlayingMini } from '../spotify/NowPlaying'
import { QuickSetup } from './QuickSetup'
import { Panel, PanelHeader } from '../../components/ui/Panel'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Feedback'
import { ResizableGroup, ResizablePanel, ResizeHandle } from '../../components/ui/Resizable'

function Clock() {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])
  return (
    <div>
      <div className="font-display text-5xl font-semibold tracking-tight tabular-nums">
        {now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
        <span className="ml-1 text-xl text-faint">{String(now.getSeconds()).padStart(2, '0')}</span>
      </div>
      <div className="mt-1 text-sm text-muted first-letter:uppercase">
        {now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      </div>
    </div>
  )
}

function Meter({ label, value, detail, icon }: { label: string; value: number; detail: string; icon: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2 text-xs">
        <span className="text-accent">{icon}</span>
        <span className="font-medium">{label}</span>
        <span className="ml-auto text-muted tabular-nums">{detail}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/7">
        <motion.div
          className="h-full rounded-full"
          style={{ background: value > 85 ? 'var(--danger)' : value > 65 ? 'var(--warning)' : 'var(--accent)' }}
          animate={{ width: `${value}%` }}
          transition={{ duration: 0.8 }}
        />
      </div>
    </div>
  )
}

function SystemGlance() {
  const [info, setInfo] = useState<SystemInfo | null>(null)
  useEffect(() => {
    let alive = true
    const load = () =>
      api.system
        .info()
        .then((i) => alive && setInfo(i))
        .catch(() => undefined)
    void load()
    const id = window.setInterval(load, 8000)
    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [])
  if (!info) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6" />
        <Skeleton className="h-6" />
      </div>
    )
  }
  const mem = ((info.totalMemory - info.freeMemory) / info.totalMemory) * 100
  const disk = info.disks[0]
  return (
    <div className="flex flex-col gap-3.5">
      <Meter label="CPU" icon={<Cpu size={13} />} value={info.cpuLoadPercent} detail={`${info.cpuLoadPercent}%`} />
      <Meter
        label="Memoria"
        icon={<MemoryStick size={13} />}
        value={mem}
        detail={`${formatBytes(info.totalMemory - info.freeMemory)} / ${formatBytes(info.totalMemory)}`}
      />
      {disk && (
        <Meter
          label={`Disco ${disk.mount.slice(0, 2)}`}
          icon={<Download size={13} />}
          value={((disk.total - disk.free) / disk.total) * 100}
          detail={`${formatBytes(disk.free)} libres`}
        />
      )}
    </div>
  )
}

const QUICK = [
  { label: 'Abre Spotify', icon: Music2 },
  { label: 'Abre mis descargas', icon: Download },
  { label: '¿Qué hora es?', icon: Sparkles },
  { label: 'Busca vídeos sobre Blender', icon: Sparkles },
  { label: 'Abre el editor', icon: FileText },
  { label: 'Busca el archivo de mi juego', icon: FolderSearch }
]

export function HomePage() {
  const name = useSettings((s) => s.settings.assistant.name)
  const userName = useSettings((s) => s.settings.assistant.userName)
  const providerSet = useSettings((s) => s.settings.ai.provider !== 'none')
  const conversations = useChat((s) => s.conversations)
  const navigate = useUi((s) => s.navigate)
  const activity = useAssistant((s) => effectiveActivity(s))
  const [text, setText] = useState('')

  const ask = async (message: string) => {
    if (!message.trim()) return
    navigate('chat')
    await useChat.getState().create()
    const ok = await useChat.getState().send(message.trim(), [])
    if (ok) setText('')
  }

  return (
    <ResizableGroup id="home">
      <ResizablePanel defaultSize="58" minSize="35">
        <div className="relative flex h-full flex-col px-8 pt-6 pb-6">
          <div className="relative z-10">
            <div className="text-[0.7rem] font-semibold tracking-[0.24em] text-accent uppercase">{greeting()}{userName ? `, ${userName}` : ''}</div>
            <h1 className="mt-1 font-display text-[2.4rem] leading-tight font-semibold tracking-tight">
              Soy <span className="text-gradient">{name}</span>. ¿Qué hacemos hoy?
            </h1>
            {!providerSet && (
              <div className="mt-2 inline-flex items-center gap-1.5 text-sm text-warning">
                Pega tu clave de Groq en "Configuración rápida" para conversar libremente <ArrowRight size={14} />
              </div>
            )}
          </div>

          <div className="relative min-h-0 flex-1">
            <div className="pointer-events-none absolute inset-x-[15%] bottom-[8%] h-24 rounded-[50%] bg-[rgb(var(--accent-rgb)/0.18)] blur-3xl" />
            <AvatarCanvas className="h-full w-full" />
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 text-xs text-faint">
              {activity === 'idle' ? 'Haz clic en Eduardo para saludarle' : ''}
            </div>
          </div>

          <form
            className="glass relative z-10 flex items-center gap-2 rounded-2xl p-2"
            onSubmit={(e) => {
              e.preventDefault()
              void ask(text)
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Pídele algo a ${name}… (p. ej. "abre Discord")`}
              className="h-11 flex-1 bg-transparent px-3 text-[0.95rem] outline-none placeholder:text-faint"
              data-testid="home-input"
            />
            <Button type="button" size="icon" variant="ghost" onClick={() => void voice.toggleListening()} aria-label="Hablar">
              <Mic size={18} />
            </Button>
            <Button type="submit" size="icon" variant="primary" aria-label="Enviar" disabled={!text.trim()}>
              <Send size={17} />
            </Button>
          </form>
          <div className="relative z-10 mt-3 flex flex-wrap gap-2">
            {QUICK.map((q) => (
              <button
                key={q.label}
                onClick={() => void ask(q.label)}
                className="no-drag flex items-center gap-1.5 rounded-full border border-line bg-[rgb(var(--surface-rgb)/0.5)] px-3 py-1.5 text-xs text-muted transition hover:border-[rgb(var(--accent-rgb)/0.4)] hover:text-fg"
              >
                <q.icon size={12} className="text-accent" /> {q.label}
              </button>
            ))}
          </div>
        </div>
      </ResizablePanel>
      <ResizeHandle />
      <ResizablePanel defaultSize="42" minSize="26">
        <div className="flex h-full flex-col gap-4 overflow-y-auto py-6 pr-6 pl-2">
          <Panel className="p-6">
            <Clock />
          </Panel>
          <QuickSetup />
          <Panel>
            <PanelHeader icon={<Music2 size={17} />} title="Ahora suena" actions={<Button size="sm" variant="ghost" onClick={() => navigate('spotify')}>Abrir</Button>} />
            <div className="px-5 pb-5">
              <NowPlayingMini />
            </div>
          </Panel>
          <Panel>
            <PanelHeader icon={<Cpu size={17} />} title="Tu equipo" actions={<Button size="sm" variant="ghost" onClick={() => navigate('system')}>Detalles</Button>} />
            <div className="px-5 pb-5">
              <SystemGlance />
            </div>
          </Panel>
          <Panel>
            <PanelHeader
              icon={<MessageCircle size={17} />}
              title="Conversaciones recientes"
              actions={<Button size="sm" variant="ghost" onClick={() => navigate('chat')}>Ver todas</Button>}
            />
            <div className="flex flex-col gap-1 px-3 pb-4">
              {conversations.slice(0, 5).map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    void useChat.getState().select(c.id)
                    navigate('chat')
                  }}
                  className="flex items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/4"
                >
                  <MessageCircle size={15} className="shrink-0 text-faint" />
                  <span className="min-w-0 flex-1 truncate text-sm">{c.title}</span>
                  <span className="shrink-0 text-xs text-faint">{relativeTime(c.updatedAt)}</span>
                </button>
              ))}
              {!conversations.length && <div className="px-2.5 py-3 text-sm text-muted">Aún no hay conversaciones. ¡Saluda a {name}!</div>}
              <Button
                variant="ghost"
                size="sm"
                className="mt-1 self-start"
                onClick={async () => {
                  try {
                    await useChat.getState().create()
                    navigate('chat')
                  } catch (err) {
                    notify('error', 'No se pudo crear', errorMessage(err))
                  }
                }}
              >
                + Nueva conversación
              </Button>
            </div>
          </Panel>
        </div>
      </ResizablePanel>
    </ResizableGroup>
  )
}
