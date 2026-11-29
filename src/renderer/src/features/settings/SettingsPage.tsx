import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bot, Code2, Cpu, Info, Mic, Monitor, Palette, Plug, Shield, ShieldCheck } from 'lucide-react'
import { cn } from '../../lib/utils'
import { PageHeader } from '../../components/ui/Panel'
import { AppearanceSection, AssistantSection } from './sections/AppearanceSection'
import { AiSection, VoiceSection } from './sections/AiVoiceSection'
import { AboutSection, DesktopSection, EditorSection, IntegrationsSection, PermissionsSection, PrivacySection, WindowsSection } from './sections/SystemSections'

const SECTIONS = [
  { id: 'appearance', label: 'Apariencia', icon: Palette, el: <AppearanceSection /> },
  { id: 'assistant', label: 'Asistente', icon: Bot, el: <AssistantSection /> },
  { id: 'ai', label: 'Inteligencia artificial', icon: Cpu, el: <AiSection /> },
  { id: 'voice', label: 'Voz y micrófono', icon: Mic, el: <VoiceSection /> },
  { id: 'integrations', label: 'Integraciones', icon: Plug, el: <IntegrationsSection /> },
  { id: 'permissions', label: 'Permisos', icon: Shield, el: <PermissionsSection /> },
  { id: 'windows', label: 'Windows y archivos', icon: Monitor, el: <WindowsSection /> },
  { id: 'privacy', label: 'Privacidad', icon: ShieldCheck, el: <PrivacySection /> },
  { id: 'desktop', label: 'Escritorio', icon: Monitor, el: <DesktopSection /> },
  { id: 'editor', label: 'Editor', icon: Code2, el: <EditorSection /> },
  { id: 'about', label: 'Acerca de', icon: Info, el: <AboutSection /> }
] as const

export default function SettingsPage() {
  const [active, setActive] = useState<(typeof SECTIONS)[number]['id']>('appearance')
  const section = SECTIONS.find((s) => s.id === active)!
  return (
    <div className="flex h-full gap-6 px-8 pt-6">
      <nav className="w-60 shrink-0 overflow-y-auto pb-6" aria-label="Secciones de ajustes">
        <PageHeader eyebrow="Configuración" title="Ajustes" />
        <div className="flex flex-col gap-0.5">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              onClick={() => setActive(s.id)}
              data-testid={`settings-${s.id}`}
              className={cn(
                'relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors',
                active === s.id ? 'text-fg' : 'text-muted hover:bg-white/4 hover:text-fg'
              )}
            >
              {active === s.id && <motion.span layoutId="settings-active" className="absolute inset-0 rounded-xl border border-[rgb(var(--accent-rgb)/0.25)] bg-[rgb(var(--accent-rgb)/0.1)]" />}
              <s.icon size={16} className={cn('relative', active === s.id && 'text-accent')} />
              <span className="relative">{s.label}</span>
            </button>
          ))}
        </div>
      </nav>
      <div className="min-w-0 flex-1 overflow-y-auto pr-2 pb-10">
        <AnimatePresence mode="wait">
          <motion.div key={active} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -6 }} transition={{ duration: 0.18 }} className="max-w-3xl pt-[4.25rem]">
            <h2 className="mb-4 font-display text-xl font-semibold">{section.label}</h2>
            {section.el}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
