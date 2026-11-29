import { motion } from 'framer-motion'
import { Activity, Command, Loader2, Mic, PanelLeftClose, PanelLeftOpen, Square } from 'lucide-react'
import { cn } from '../../lib/utils'
import { shortcutLabel } from '../../lib/api'
import { useUi } from '../../stores/uiStore'
import { usePermissions } from '../../stores/permissionStore'
import { useSettings } from '../../stores/settingsStore'
import { useVoice } from '../../features/voice/voiceStore'
import { voice } from '../../features/voice/voiceController'
import { Logo } from '../brand/Logo'
import { NAV_ITEMS } from './navigation'

function DockButton({
  icon,
  label,
  onClick,
  active,
  badge,
  collapsed,
  testId
}: {
  icon: React.ReactNode
  label: string
  onClick(): void
  active?: boolean
  badge?: number
  collapsed: boolean
  testId?: string
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      data-testid={testId}
      className={cn(
        'no-drag group relative flex flex-1 flex-col items-center justify-center gap-1 rounded-2xl border py-2.5 text-[0.68rem] font-medium transition-all',
        active
          ? 'glow-ring border-transparent bg-[rgb(var(--accent-rgb)/0.16)] text-accent'
          : 'border-line bg-[rgb(var(--surface-rgb)/0.5)] text-muted hover:border-line-strong hover:text-fg'
      )}
    >
      {icon}
      {!collapsed && <span>{label}</span>}
      {!!badge && (
        <span className="absolute -top-1 -right-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-warning px-1 text-[0.6rem] font-bold text-black">
          {badge}
        </span>
      )}
    </button>
  )
}

/** Barra lateral: marca, navegación principal y los tres accesos principales en la zona inferior. */
export function Sidebar() {
  const { route, navigate, sidebarCollapsed: collapsed, toggleSidebar, setPalette, setActivity, activityOpen } = useUi()
  const pending = usePermissions((s) => s.queue.length)
  const phase = useVoice((s) => s.phase)
  const name = useSettings((s) => s.settings.assistant.name)

  return (
    <motion.aside
      animate={{ width: collapsed ? 84 : 236 }}
      transition={{ type: 'spring', stiffness: 380, damping: 36 }}
      className="relative z-20 flex shrink-0 flex-col border-r border-line bg-[rgb(var(--surface-rgb)/calc(var(--glass-alpha)*0.6))] backdrop-blur-xl"
    >
      <div className={cn('flex items-center gap-3 px-5 pt-5 pb-6', collapsed && 'justify-center px-0')}>
        <Logo size={collapsed ? 36 : 38} />
        {!collapsed && (
          <div className="min-w-0">
            <div className="font-display text-[1.05rem] font-bold tracking-[0.2em] text-gradient">EDWARD</div>
            <div className="truncate text-[0.7rem] text-muted">con {name}</div>
          </div>
        )}
      </div>

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3" aria-label="Navegación principal">
        {NAV_ITEMS.map((item) => {
          const active = route === item.id
          const Icon = item.icon
          return (
            <button
              key={item.id}
              data-testid={`nav-${item.id}`}
              onClick={() => navigate(item.id)}
              title={collapsed ? `${item.label} (${shortcutLabel(item.shortcut ?? '')})` : item.description}
              className={cn(
                'no-drag group relative flex h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors',
                collapsed && 'justify-center px-0',
                active ? 'text-fg' : 'text-muted hover:bg-[rgb(var(--border-rgb)/0.05)] hover:text-fg'
              )}
            >
              {active && (
                <motion.span
                  layoutId="nav-active"
                  className="absolute inset-0 rounded-xl border border-[rgb(var(--accent-rgb)/0.28)] bg-gradient-to-r from-[rgb(var(--accent-rgb)/0.2)] to-[rgb(var(--accent-rgb)/0.04)]"
                  transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                />
              )}
              {active && <motion.span layoutId="nav-bar" className="absolute top-2.5 bottom-2.5 -left-3 w-1 rounded-r-full bg-accent shadow-[0_0_12px_var(--accent)]" />}
              <Icon size={18} className={cn('relative shrink-0', active && 'text-accent')} />
              {!collapsed && <span className="relative font-medium">{item.label}</span>}
              {!collapsed && item.shortcut && (
                <span className="relative ml-auto text-[0.62rem] text-faint opacity-0 transition-opacity group-hover:opacity-100">{shortcutLabel(item.shortcut)}</span>
              )}
            </button>
          )
        })}
      </nav>

      <div className="px-3 pt-3 pb-3">
        <div className="hairline mb-3" />
        <div className={cn('flex gap-2', collapsed && 'flex-col')}>
          <DockButton
            collapsed={collapsed}
            testId="dock-voice"
            label={phase === 'recording' ? 'Enviar' : phase === 'speaking' ? 'Callar' : 'Hablar'}
            active={phase === 'recording'}
            onClick={() => (phase === 'speaking' ? voice.stopSpeaking() : void voice.toggleListening())}
            icon={
              phase === 'transcribing' ? (
                <Loader2 size={18} className="animate-spin" />
              ) : phase === 'speaking' ? (
                <Square size={16} />
              ) : (
                <Mic size={18} />
              )
            }
          />
          <DockButton collapsed={collapsed} testId="dock-palette" label="Comandos" onClick={() => setPalette(true)} icon={<Command size={18} />} />
          <DockButton
            collapsed={collapsed}
            testId="dock-activity"
            label="Actividad"
            active={activityOpen}
            badge={pending}
            onClick={() => setActivity(!activityOpen)}
            icon={<Activity size={18} />}
          />
        </div>
        <button
          onClick={toggleSidebar}
          className="no-drag mt-3 flex w-full items-center justify-center gap-2 rounded-lg py-1.5 text-[0.7rem] text-faint hover:text-muted"
          aria-label={collapsed ? 'Expandir barra lateral' : 'Contraer barra lateral'}
        >
          {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          {!collapsed && 'Contraer'}
        </button>
      </div>
    </motion.aside>
  )
}
