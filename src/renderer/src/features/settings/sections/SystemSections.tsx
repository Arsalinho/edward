import { useEffect, useState } from 'react'
import { ExternalLink, FolderOpen, FolderPlus, Link2, Music2, Trash2 } from 'lucide-react'
import { PERMISSION_CATEGORIES, type AppInfo, type PermissionPolicy } from '@shared/types'
import { api, errorMessage } from '../../../lib/api'
import { notify } from '../../../stores/notificationStore'
import { useSettings } from '../../../stores/settingsStore'
import { useChat } from '../../../stores/chatStore'
import { useUi } from '../../../stores/uiStore'
import { Button } from '../../../components/ui/Button'
import { FieldRow, Input, Segmented, Select, Switch } from '../../../components/ui/Field'
import { Badge } from '../../../components/ui/Feedback'
import { Modal } from '../../../components/ui/Modal'
import { CATEGORY_LABEL } from '../../../components/overlays/PermissionDialog'
import { useSpotify } from '../../spotify/spotifyStore'
import { ExternalLinkText, SecretField, SettingsCard } from '../common'

export function IntegrationsSection() {
  const { settings, update } = useSettings()
  const [clientId, setClientId] = useState(settings.integrations.spotifyClientId)
  const status = useSpotify((s) => s.status)
  useEffect(() => {
    void useSpotify.getState().refreshStatus()
  }, [settings.integrations.spotifyClientId])
  return (
    <>
      <SettingsCard title="Spotify" description="Integración oficial con la Web API de Spotify mediante OAuth 2.0 con PKCE (sin secreto de cliente). Controlar la reproducción requiere Spotify Premium.">
        <div className="py-3.5 text-xs leading-relaxed text-muted">
          1. Crea una app en el <ExternalLinkText href="https://developer.spotify.com/dashboard">panel de desarrolladores de Spotify</ExternalLinkText> (selecciona "Web API").
          <br />
          2. Añade este Redirect URI: <code className="selectable rounded bg-black/30 px-1.5 py-0.5 text-accent">{status?.redirectUri ?? 'http://127.0.0.1:43821/callback'}</code>
          <br />
          3. Si la app está en modo de desarrollo, añade tu correo de Spotify en "User Management".
          <br />
          4. Pega aquí el Client ID y pulsa Conectar.
        </div>
        <FieldRow label="Client ID">
          <Input
            className="w-80 font-mono text-xs"
            value={clientId}
            placeholder="32 caracteres hexadecimales"
            onChange={(e) => setClientId(e.target.value)}
            onBlur={() => clientId.trim() !== settings.integrations.spotifyClientId && void update({ integrations: { spotifyClientId: clientId.trim() } })}
          />
        </FieldRow>
        <FieldRow label="Estado">
          <div className="flex items-center gap-2">
            {status?.connected ? <Badge tone="accent">Conectado{status.user ? ` · ${status.user.displayName}` : ''}</Badge> : <Badge>No conectado</Badge>}
            <Button
              size="sm"
              variant={status?.connected ? 'ghost' : 'primary'}
              icon={status?.connected ? <Music2 size={14} /> : <Link2 size={14} />}
              disabled={!settings.integrations.spotifyClientId}
              onClick={() => (status?.connected ? useUi.getState().navigate('spotify') : void api.spotify.connect().then((s) => useSpotify.setState({ status: s })).catch((err) => notify('error', 'Spotify', errorMessage(err))))}
            >
              {status?.connected ? 'Abrir Música' : 'Conectar'}
            </Button>
          </div>
        </FieldRow>
      </SettingsCard>
      <SettingsCard title="ElevenLabs" description="Voz humana y natural para Eduardo (plan gratuito con unos 10.000 caracteres al mes). Al guardar la clave se activa sola; la voz concreta se elige en Ajustes → Voz y micrófono.">
        <SecretField
          secretKey="elevenlabs_api_key"
          label="Clave de API de ElevenLabs"
          placeholder="sk_…"
          help={<>Créala en <ExternalLinkText href="https://elevenlabs.io/app/settings/api-keys">elevenlabs.io → API Keys</ExternalLinkText>.</>}
        />
      </SettingsCard>
      <SettingsCard title="YouTube" description="Opcional: con una clave de YouTube Data API v3 verás los resultados de búsqueda dentro de EDWARD. Sin clave, las búsquedas se abren en tu navegador.">
        <SecretField
          secretKey="youtube_api_key"
          label="Clave de YouTube Data API v3"
          placeholder="AIza…"
          help={<>Créala en <ExternalLinkText href="https://console.cloud.google.com/apis/library/youtube.googleapis.com">Google Cloud Console</ExternalLinkText> (habilita "YouTube Data API v3" y crea una clave de API).</>}
        />
      </SettingsCard>
    </>
  )
}

const POLICY_OPTIONS: { value: PermissionPolicy; label: string }[] = [
  { value: 'allow', label: 'Permitir' },
  { value: 'ask', label: 'Preguntar' },
  { value: 'deny', label: 'Bloquear' }
]

const POLICY_HELP: Partial<Record<(typeof PERMISSION_CATEGORIES)[number], string>> = {
  launch_app: 'Las apps nuevas (pendientes) siempre piden confirmación la primera vez.',
  close_app: 'Cerrar aplicaciones siempre pide confirmación.',
  open_file: 'Los ejecutables y scripts nunca se abren por orden de la IA.'
}

export function PermissionsSection() {
  const { settings, update } = useSettings()
  return (
    <SettingsCard title="Permisos de Windows" description="Qué puede hacer Eduardo sin preguntarte. Cada acción queda en el registro de actividad, y puedes cancelar las pendientes.">
      {PERMISSION_CATEGORIES.map((c) => (
        <FieldRow key={c} label={CATEGORY_LABEL[c]} description={POLICY_HELP[c]}>
          <Segmented value={settings.permissions[c]} onChange={(v) => void update({ permissions: { [c]: v } })} options={POLICY_OPTIONS} />
        </FieldRow>
      ))}
      <div className="flex gap-2 py-3.5">
        <Button onClick={() => useUi.getState().navigate('system')}>Gestionar aplicaciones autorizadas</Button>
        <Button variant="ghost" onClick={() => useUi.getState().setActivity(true)}>
          Ver registro de acciones
        </Button>
      </div>
    </SettingsCard>
  )
}

export function WindowsSection() {
  const { settings, update } = useSettings()
  const projects = settings.files.projectFolders
  const roots = settings.files.extraSearchRoots
  const [name, setName] = useState('')

  const addProject = async () => {
    const path = await api.system.files.pickFolder()
    if (!path) return
    const label = name.trim() || path.split(/[\\/]/).filter(Boolean).pop() || 'Proyectos'
    await update({ files: { projectFolders: [...projects.filter((p) => p.path !== path), { name: label, path }] } })
    setName('')
  }

  return (
    <>
      <SettingsCard title="Carpetas de proyectos" description='Eduardo podrá abrirlas por nombre ("abre mi carpeta de proyectos") y buscar archivos dentro, aunque no estén indexadas por Windows.'>
        {projects.map((p) => (
          <div key={p.path} className="flex items-center gap-3 py-3">
            <FolderOpen size={16} className="text-warning" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{p.name}</div>
              <div className="truncate text-xs text-faint">{p.path}</div>
            </div>
            <Button size="icon-sm" variant="ghost" title="Abrir" onClick={() => void api.system.files.open(p.path)}>
              <ExternalLink size={14} />
            </Button>
            <Button size="icon-sm" variant="ghost" title="Quitar" onClick={() => void update({ files: { projectFolders: projects.filter((x) => x.path !== p.path) } })}>
              <Trash2 size={14} />
            </Button>
          </div>
        ))}
        <div className="flex gap-2 py-3.5">
          <Input className="w-56" placeholder="Nombre (p. ej. Proyectos)" value={name} onChange={(e) => setName(e.target.value)} />
          <Button variant="primary" icon={<FolderPlus size={15} />} onClick={() => void addProject()}>
            Añadir carpeta…
          </Button>
        </div>
      </SettingsCard>
      <SettingsCard title="Búsqueda de archivos" description="Además del índice de Windows (tu carpeta de usuario), se recorren estas carpetas.">
        {roots.map((r) => (
          <div key={r} className="flex items-center gap-3 py-3">
            <FolderOpen size={16} className="text-accent" />
            <span className="min-w-0 flex-1 truncate text-sm">{r}</span>
            <Button size="icon-sm" variant="ghost" onClick={() => void update({ files: { extraSearchRoots: roots.filter((x) => x !== r) } })}>
              <Trash2 size={14} />
            </Button>
          </div>
        ))}
        <div className="py-3.5">
          <Button
            icon={<FolderPlus size={15} />}
            onClick={async () => {
              const p = await api.system.files.pickFolder()
              if (p && !roots.includes(p)) await update({ files: { extraSearchRoots: [...roots, p] } })
            }}
          >
            Añadir carpeta de búsqueda…
          </Button>
        </div>
      </SettingsCard>
    </>
  )
}

export function PrivacySection() {
  const { settings, update } = useSettings()
  const p = settings.privacy
  const [confirm, setConfirm] = useState(false)
  return (
    <SettingsCard title="Privacidad" description="Todo se guarda localmente en tu PC. Las claves se cifran con Windows y nunca se muestran.">
      <FieldRow label="Guardar historial de conversaciones" description="Si lo desactivas, las conversaciones nuevas se borran al cerrar EDWARD.">
        <Switch checked={p.saveHistory} onChange={(v) => void update({ privacy: { saveHistory: v } })} label="Guardar historial" />
      </FieldRow>
      <FieldRow label="Memoria activada">
        <Switch checked={p.memoryEnabled} onChange={(v) => void update({ privacy: { memoryEnabled: v } })} label="Memoria" />
      </FieldRow>
      <FieldRow label="Eduardo puede guardar recuerdos por sí mismo">
        <Switch checked={p.aiCanWriteMemory} onChange={(v) => void update({ privacy: { aiCanWriteMemory: v } })} label="Escritura de memoria" />
      </FieldRow>
      <FieldRow label="Cámara y micrófono" description="Sólo se activan cuando tú pulsas el botón correspondiente, con indicador visible en la barra superior. No se graba nada en disco.">
        <Badge tone="accent">Protegido</Badge>
      </FieldRow>
      <div className="flex flex-wrap gap-2 py-3.5">
        <Button variant="danger" icon={<Trash2 size={15} />} onClick={() => setConfirm(true)}>
          Borrar todo el historial
        </Button>
        <Button variant="ghost" icon={<FolderOpen size={15} />} onClick={() => void api.app.openUserData()}>
          Abrir carpeta de datos
        </Button>
      </div>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title="¿Borrar todas las conversaciones?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                setConfirm(false)
                try {
                  await api.chat.clearAll()
                  useChat.setState({ conversations: [], messages: {}, activeId: null })
                  notify('success', 'Historial borrado')
                } catch (err) {
                  notify('error', 'No se pudo borrar', errorMessage(err))
                }
              }}
            >
              Borrar
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">Se eliminarán todas las conversaciones y mensajes. Los recuerdos de la memoria se conservan.</p>
      </Modal>
    </SettingsCard>
  )
}

export function DesktopSection() {
  const { settings, update } = useSettings()
  const s = settings.system
  return (
    <SettingsCard title="Experiencia de escritorio">
      <FieldRow label="Iniciar con Windows" description="EDWARD arrancará minimizado en la bandeja al iniciar sesión (sólo en la versión instalada).">
        <Switch checked={s.launchAtStartup} onChange={(v) => void update({ system: { launchAtStartup: v } })} label="Inicio automático" />
      </FieldRow>
      <FieldRow label="Iniciar minimizado">
        <Switch checked={s.startMinimized} onChange={(v) => void update({ system: { startMinimized: v } })} label="Iniciar minimizado" />
      </FieldRow>
      <FieldRow label="Icono en la bandeja del sistema">
        <Switch checked={s.trayEnabled} onChange={(v) => void update({ system: { trayEnabled: v } })} label="Bandeja" />
      </FieldRow>
      <FieldRow label="Cerrar a la bandeja" description="Al pulsar la X, EDWARD sigue disponible en la bandeja.">
        <Switch checked={s.closeToTray} disabled={!s.trayEnabled} onChange={(v) => void update({ system: { closeToTray: v } })} label="Cerrar a bandeja" />
      </FieldRow>
      <FieldRow label="Notificaciones de Windows" description="Avisos cuando Eduardo responde o necesita tu confirmación con la ventana en segundo plano.">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void api.app.notify('EDWARD', 'Las notificaciones funcionan correctamente.')}>
            Probar
          </Button>
          <Switch checked={s.notifications} onChange={(v) => void update({ system: { notifications: v } })} label="Notificaciones" />
        </div>
      </FieldRow>
    </SettingsCard>
  )
}

export function EditorSection() {
  const { settings, update } = useSettings()
  const e = settings.editor
  return (
    <SettingsCard title="Editor">
      <FieldRow label="Guardado automático">
        <Switch checked={e.autoSave} onChange={(v) => void update({ editor: { autoSave: v } })} label="Guardado automático" />
      </FieldRow>
      <FieldRow label="Retardo del guardado automático">
        <Select className="w-32" value={e.autoSaveDelayMs} disabled={!e.autoSave} onChange={(x) => void update({ editor: { autoSaveDelayMs: Number(x.target.value) } })}>
          {[800, 1500, 3000, 5000, 10000].map((n) => (
            <option key={n} value={n}>
              {n / 1000} s
            </option>
          ))}
        </Select>
      </FieldRow>
      <FieldRow label="Tamaño de letra">
        <Select className="w-32" value={e.fontSize} onChange={(x) => void update({ editor: { fontSize: Number(x.target.value) } })}>
          {[12, 13, 14, 15, 16, 18, 20].map((n) => (
            <option key={n} value={n}>
              {n} px
            </option>
          ))}
        </Select>
      </FieldRow>
      <FieldRow label="Ajuste de línea">
        <Switch checked={e.wordWrap} onChange={(v) => void update({ editor: { wordWrap: v } })} label="Ajuste de línea" />
      </FieldRow>
      <FieldRow label="Minimapa">
        <Switch checked={e.minimap} onChange={(v) => void update({ editor: { minimap: v } })} label="Minimapa" />
      </FieldRow>
    </SettingsCard>
  )
}

export function AboutSection() {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => {
    void api.app.info().then(setInfo)
  }, [])
  return (
    <SettingsCard title="Acerca de EDWARD">
      {info && (
        <>
          <FieldRow label="Versión">{info.version}</FieldRow>
          <FieldRow label="Electron / Chromium / Node">
            <span className="text-xs text-muted">
              {info.electron} · {info.chrome} · {info.node}
            </span>
          </FieldRow>
          <FieldRow label="Cifrado de claves (Windows DPAPI)">{info.safeStorageAvailable ? <Badge tone="accent">Disponible</Badge> : <Badge tone="danger">No disponible</Badge>}</FieldRow>
          <FieldRow label="Datos de la aplicación">
            <Button size="sm" variant="ghost" icon={<FolderOpen size={14} />} onClick={() => void api.app.openUserData()}>
              Abrir
            </Button>
          </FieldRow>
        </>
      )}
      <div className="py-3.5">
        <Button variant="ghost" onClick={() => setConfirm(true)}>
          Restablecer ajustes por defecto
        </Button>
      </div>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title="¿Restablecer los ajustes?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                setConfirm(false)
                useSettings.getState().replace(await api.settings.reset())
                notify('success', 'Ajustes restablecidos')
              }}
            >
              Restablecer
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">Se restablecen apariencia, voz, permisos y demás ajustes. Las conversaciones, recuerdos y claves guardadas se conservan.</p>
      </Modal>
    </SettingsCard>
  )
}
