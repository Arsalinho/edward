import { useState } from 'react'
import { Check } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { isMac } from '../../../lib/api'
import { useSettings } from '../../../stores/settingsStore'
import { FieldRow, Input, Segmented, Select, Slider, Switch, Textarea } from '../../../components/ui/Field'
import { SettingsCard } from '../common'

const ACCENTS = ['#10d98a', '#22e3b8', '#5cff9d', '#38bdf8', '#a78bfa', '#f472b6', '#fbbf24', '#f97316']

const THEMES = [
  { id: 'emerald', label: 'Esmeralda', preview: 'linear-gradient(135deg,#040706,#0d2a1d 60%,#10d98a)' },
  { id: 'graphite', label: 'Grafito', preview: 'linear-gradient(135deg,#08090a,#1c1f22 60%,#5b6560)' },
  { id: 'aurora', label: 'Aurora', preview: 'linear-gradient(135deg,#02080c,#0a2a3a 55%,#6d5dfc)' }
] as const

export function AppearanceSection() {
  const { settings, update } = useSettings()
  const a = settings.appearance
  const [transparency, setTransparency] = useState(a.transparency)
  const [scale, setScale] = useState(a.uiScale)
  return (
    <>
      <SettingsCard title="Tema" description="Identidad visual de EDWARD.">
        <div className="grid grid-cols-3 gap-3 py-3.5">
          {THEMES.map((t) => (
            <button
              key={t.id}
              onClick={() => void update({ appearance: { theme: t.id } })}
              className={cn('overflow-hidden rounded-2xl border text-left transition', a.theme === t.id ? 'glow-ring border-transparent' : 'border-line hover:border-line-strong')}
            >
              <div className="h-20" style={{ background: t.preview }} />
              <div className="flex items-center justify-between px-3 py-2 text-sm">
                {t.label} {a.theme === t.id && <Check size={14} className="text-accent" />}
              </div>
            </button>
          ))}
        </div>
        <FieldRow label="Color de acento" description="Se usa en estados activos, brillos y en la luz de contorno de Eduardo.">
          <div className="flex items-center gap-2">
            {ACCENTS.map((c) => (
              <button
                key={c}
                aria-label={`Acento ${c}`}
                onClick={() => void update({ appearance: { accent: c } })}
                className={cn('h-7 w-7 rounded-full border-2 transition', a.accent === c ? 'scale-110 border-white' : 'border-transparent hover:scale-105')}
                style={{ background: c, boxShadow: a.accent === c ? `0 0 14px ${c}` : undefined }}
              />
            ))}
            <input type="color" value={a.accent} onChange={(e) => void update({ appearance: { accent: e.target.value } })} className="h-7 w-9 cursor-pointer rounded bg-transparent" aria-label="Color personalizado" />
          </div>
        </FieldRow>
      </SettingsCard>
      <SettingsCard title="Cristal y profundidad">
        <FieldRow label="Transparencias" description={`${transparency}% · intensidad del efecto cristal en paneles.`}>
          <div className="w-56">
            <Slider value={transparency} min={0} max={100} onChange={setTransparency} onCommit={(v) => void update({ appearance: { transparency: v } })} label="Transparencias" />
          </div>
        </FieldRow>
        {!isMac && (
          <FieldRow label="Material de ventana de Windows" description="Mica o acrílico dejan ver el escritorio a través de la ventana (Windows 11).">
            <Segmented
              value={a.windowMaterial}
              onChange={(v) => void update({ appearance: { windowMaterial: v } })}
              options={[
                { value: 'none', label: 'Sólido' },
                { value: 'mica', label: 'Mica' },
                { value: 'acrylic', label: 'Acrílico' }
              ]}
            />
          </FieldRow>
        )}
      </SettingsCard>
      <SettingsCard title="Tamaño y movimiento">
        <FieldRow label="Tamaño de la interfaz" description={`${Math.round(scale * 100)}%`}>
          <div className="w-56">
            <Slider value={scale} min={0.8} max={1.3} step={0.05} onChange={setScale} onCommit={(v) => void update({ appearance: { uiScale: v } })} label="Tamaño de interfaz" />
          </div>
        </FieldRow>
        <FieldRow label="Intensidad de animaciones">
          <Segmented
            value={a.animation}
            onChange={(v) => void update({ appearance: { animation: v } })}
            options={[
              { value: 'off', label: 'Sin animación' },
              { value: 'reduced', label: 'Reducidas' },
              { value: 'full', label: 'Completas' }
            ]}
          />
        </FieldRow>
        <FieldRow label="Calidad del avatar 3D" description="Alta usa gelatina con refracción física; baja consume menos GPU.">
          <Segmented
            value={a.avatarQuality}
            onChange={(v) => void update({ appearance: { avatarQuality: v } })}
            options={[
              { value: 'low', label: 'Baja' },
              { value: 'high', label: 'Alta' }
            ]}
          />
        </FieldRow>
      </SettingsCard>
    </>
  )
}

export function AssistantSection() {
  const { settings, update } = useSettings()
  const s = settings.assistant
  const [name, setName] = useState(s.name)
  const [userName, setUserName] = useState(s.userName)
  const [personality, setPersonality] = useState(s.personality)
  return (
    <>
      <SettingsCard title="Identidad">
        <FieldRow label="Nombre del asistente">
          <Input className="w-56" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && void update({ assistant: { name: name.trim() } })} />
        </FieldRow>
        <FieldRow label="¿Cómo te llamas?" description="Eduardo lo usará para dirigirse a ti.">
          <Input className="w-56" value={userName} maxLength={60} onChange={(e) => setUserName(e.target.value)} onBlur={() => void update({ assistant: { userName: userName.trim() } })} />
        </FieldRow>
        <FieldRow label="Idioma de las respuestas">
          <Select className="w-56" value={s.language} onChange={(e) => void update({ assistant: { language: e.target.value as 'es' | 'en' } })}>
            <option value="es">Español</option>
            <option value="en">English</option>
          </Select>
        </FieldRow>
      </SettingsCard>
      <SettingsCard title="Personalidad" description="Instrucciones adicionales que Eduardo seguirá siempre (tono, formato, intereses…).">
        <div className="py-3.5">
          <Textarea
            value={personality}
            onChange={(e) => setPersonality(e.target.value)}
            onBlur={() => void update({ assistant: { personality } })}
            placeholder="Ej.: Tutéame, sé muy directo y usa ejemplos de desarrollo de videojuegos."
            maxLength={4000}
          />
        </div>
      </SettingsCard>
      <SettingsCard title="Comportamiento">
        <FieldRow label="Órdenes directas instantáneas" description='Órdenes claras como "abre Spotify" o "pausa" se ejecutan al momento, sin pasar por la IA (funcionan sin conexión).'>
          <Switch checked={s.directCommands} onChange={(v) => void update({ assistant: { directCommands: v } })} label="Órdenes directas" />
        </FieldRow>
        <FieldRow label="Pasos máximos por petición" description="Número máximo de herramientas encadenadas en una respuesta.">
          <Select className="w-28" value={s.maxToolSteps} onChange={(e) => void update({ assistant: { maxToolSteps: Number(e.target.value) } })}>
            {[2, 4, 6, 8, 12, 16].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        </FieldRow>
      </SettingsCard>
    </>
  )
}
