import { useEffect, useState, type ReactNode } from 'react'
import { create } from 'zustand'
import { CheckCircle2, KeyRound, Trash2 } from 'lucide-react'
import type { SecretKey } from '@shared/settings'
import { api, errorMessage } from '../../lib/api'
import { notify } from '../../stores/notificationStore'
import { Panel } from '../../components/ui/Panel'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { Badge } from '../../components/ui/Feedback'

export function SettingsCard({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Panel className="mb-5 px-6 py-5">
      <div className="mb-1 font-display text-[0.95rem] font-semibold">{title}</div>
      {description && <div className="mb-2 text-xs leading-relaxed text-muted">{description}</div>}
      <div className="divide-y divide-[rgb(var(--border-rgb)/0.07)]">{children}</div>
    </Panel>
  )
}

interface SecretsState {
  available: boolean
  keys: Partial<Record<SecretKey, boolean>>
  load(): Promise<void>
}

export const useSecrets = create<SecretsState>((set) => ({
  available: true,
  keys: {},
  async load() {
    try {
      const s = await api.secrets.status()
      set({ available: s.available, keys: s.keys })
    } catch {
      /* se mostrará como no configurada */
    }
  }
}))

/** Campo de clave secreta de sólo escritura: el valor nunca vuelve al renderer. */
export function SecretField({ secretKey, label, placeholder, help }: { secretKey: SecretKey; label: string; placeholder?: string; help?: ReactNode }) {
  const { keys, available, load } = useSecrets()
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const configured = !!keys[secretKey]

  useEffect(() => {
    void load()
  }, [load])

  const save = async () => {
    setSaving(true)
    try {
      const enabled = await api.secrets.set(secretKey, value)
      setValue('')
      await load()
      notify('success', `${label} guardada de forma cifrada`, enabled.length ? `${enabled.join('. ')}.` : undefined)
    } catch (err) {
      notify('error', 'No se pudo guardar la clave', errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="py-3.5">
      <div className="mb-2 flex items-center gap-2">
        <KeyRound size={14} className="text-accent" />
        <span className="text-sm font-medium">{label}</span>
        {configured ? (
          <Badge tone="accent">
            <CheckCircle2 size={10} /> Configurada (cifrada)
          </Badge>
        ) : (
          <Badge>Sin configurar</Badge>
        )}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (value.trim()) void save()
        }}
      >
        <div className="flex-1">
          <Input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={configured ? '•••••••• (escribe para reemplazarla)' : (placeholder ?? 'Pega aquí la clave')}
            disabled={!available}
            data-testid={`secret-${secretKey}`}
          />
        </div>
        <Button type="submit" variant="primary" loading={saving} disabled={!value.trim() || !available}>
          Guardar
        </Button>
        {configured && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            title="Eliminar clave"
            onClick={async () => {
              await api.secrets.clear(secretKey)
              await load()
              notify('info', `${label} eliminada`)
            }}
          >
            <Trash2 size={15} />
          </Button>
        )}
      </form>
      {!available && <div className="mt-1.5 text-xs text-danger">El cifrado de Windows no está disponible: no se pueden guardar claves.</div>}
      {help && <div className="mt-1.5 text-xs leading-relaxed text-faint">{help}</div>}
    </div>
  )
}

export function ExternalLinkText({ href, children }: { href: string; children: ReactNode }) {
  return (
    <button type="button" className="text-accent underline underline-offset-2" onClick={() => void api.system.openUrl(href)}>
      {children}
    </button>
  )
}
