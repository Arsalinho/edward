import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Mic, PlugZap, RefreshCw, Volume2 } from 'lucide-react'
import { ANTHROPIC_MODELS, GROQ_MODELS, OPENAI_MODELS } from '@shared/settings'
import type { ElevenVoice } from '@shared/api'
import { api, errorMessage } from '../../../lib/api'
import { notify } from '../../../stores/notificationStore'
import { useSettings } from '../../../stores/settingsStore'
import { Button } from '../../../components/ui/Button'
import { FieldRow, Input, Segmented, Select, Slider, Switch } from '../../../components/ui/Field'
import { Badge } from '../../../components/ui/Feedback'
import { voice } from '../../voice/voiceController'
import { useWakeWord, type WakeStatus } from '../../voice/wakeWord'
import { Modal } from '../../../components/ui/Modal'
import { ExternalLinkText, SecretField, SettingsCard, useSecrets } from '../common'

function ModelInput({ value, suggestions, onChange, listId }: { value: string; suggestions: string[]; onChange(v: string): void; listId: string }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return (
    <>
      <Input className="w-64" list={listId} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() && v !== value && onChange(v.trim())} />
      <datalist id={listId}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </>
  )
}

export function AiSection() {
  const { settings, update } = useSettings()
  const ai = settings.ai
  const [testing, setTesting] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [baseUrl, setBaseUrl] = useState(ai.compatibleBaseUrl)

  const test = async () => {
    setTesting(true)
    setResult(null)
    try {
      const r = await api.ai.test()
      setResult(`${r.provider} · ${r.model}: "${r.reply}"`)
      notify('success', 'Conexión con la IA correcta')
    } catch (err) {
      notify('error', 'La prueba falló', errorMessage(err))
    } finally {
      setTesting(false)
    }
  }

  const loadModels = async (which: 'openai' | 'groq' | 'compatible') => {
    try {
      const list = await api.ai.listModels(which)
      setModels(list)
      notify('success', `${list.length} modelos disponibles`)
    } catch (err) {
      notify('error', 'No se pudieron listar los modelos', errorMessage(err))
    }
  }

  return (
    <>
      <SettingsCard title="Proveedor de IA" description="Eduardo usa APIs reales de IA. Las claves se cifran con el almacén seguro de Windows (DPAPI) y nunca salen del proceso principal.">
        <FieldRow label="Proveedor">
          <Segmented
            value={ai.provider}
            onChange={(v) => void update({ ai: { provider: v } })}
            options={[
              { value: 'none', label: 'Ninguno' },
              { value: 'anthropic', label: 'Anthropic' },
              { value: 'openai', label: 'OpenAI' },
              { value: 'groq', label: 'Groq' },
              { value: 'compatible', label: 'Compatible' }
            ]}
          />
        </FieldRow>
        {ai.provider === 'none' && (
          <div className="py-3.5 text-sm text-muted">Sin proveedor, Eduardo sólo entiende órdenes directas ("abre Spotify", "pausa", "¿qué hora es?").</div>
        )}
        {ai.provider === 'anthropic' && (
          <>
            <SecretField secretKey="anthropic_api_key" label="Clave de API de Anthropic" placeholder="sk-ant-…" help={<>Consíguela en <ExternalLinkText href="https://console.anthropic.com/settings/keys">console.anthropic.com</ExternalLinkText>.</>} />
            <FieldRow label="Modelo">
              <Select className="w-64" value={ai.anthropicModel} onChange={(e) => void update({ ai: { anthropicModel: e.target.value } })}>
                {ANTHROPIC_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </FieldRow>
            <FieldRow label="Esfuerzo de razonamiento" description="Bajo responde más rápido (ideal para chat y voz); alto razona más a fondo.">
              <Segmented
                value={ai.effort}
                onChange={(v) => void update({ ai: { effort: v } })}
                options={[
                  { value: 'low', label: 'Bajo' },
                  { value: 'medium', label: 'Medio' },
                  { value: 'high', label: 'Alto' }
                ]}
              />
            </FieldRow>
          </>
        )}
        {ai.provider === 'openai' && (
          <>
            <SecretField secretKey="openai_api_key" label="Clave de API de OpenAI" placeholder="sk-…" help={<>Consíguela en <ExternalLinkText href="https://platform.openai.com/api-keys">platform.openai.com</ExternalLinkText>.</>} />
            <FieldRow label="Modelo" description="Escribe el identificador o carga la lista de tu cuenta.">
              <div className="flex gap-2">
                <ModelInput listId="openai-models" value={ai.openaiModel} suggestions={[...OPENAI_MODELS.map((m) => m.id), ...models]} onChange={(v) => void update({ ai: { openaiModel: v } })} />
                <Button size="icon" variant="ghost" title="Cargar modelos" onClick={() => void loadModels('openai')}>
                  <RefreshCw size={15} />
                </Button>
              </div>
            </FieldRow>
          </>
        )}
        {ai.provider === 'groq' && (
          <>
            <SecretField
              secretKey="groq_api_key"
              label="Clave de API de Groq"
              placeholder="gsk_…"
              help={<>Gratuita en <ExternalLinkText href="https://console.groq.com/keys">console.groq.com</ExternalLinkText>. La misma clave sirve también para hablarle por voz.</>}
            />
            <FieldRow label="Modelo" description="Llama 3.3 70B es el más equilibrado para conversar en español y usar herramientas.">
              <div className="flex gap-2">
                <ModelInput listId="groq-models" value={ai.groqModel} suggestions={[...GROQ_MODELS.map((m) => m.id), ...models]} onChange={(v) => void update({ ai: { groqModel: v } })} />
                <Button size="icon" variant="ghost" title="Cargar modelos de tu cuenta" onClick={() => void loadModels('groq')}>
                  <RefreshCw size={15} />
                </Button>
              </div>
            </FieldRow>
          </>
        )}
        {ai.provider === 'compatible' && (
          <>
            <FieldRow label="URL del servidor" description="Cualquier API compatible con OpenAI: Ollama (http://127.0.0.1:11434/v1), LM Studio, OpenRouter, Groq…">
              <Input className="w-72" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} onBlur={() => void update({ ai: { compatibleBaseUrl: baseUrl.trim() } })} />
            </FieldRow>
            <FieldRow label="Modelo">
              <div className="flex gap-2">
                <ModelInput listId="compat-models" value={ai.compatibleModel} suggestions={models} onChange={(v) => void update({ ai: { compatibleModel: v } })} />
                <Button size="icon" variant="ghost" title="Cargar modelos del servidor" onClick={() => void loadModels('compatible')}>
                  <RefreshCw size={15} />
                </Button>
              </div>
            </FieldRow>
            <SecretField secretKey="compatible_api_key" label="Clave de API (opcional)" help="Ollama y LM Studio en local no la necesitan." />
          </>
        )}
        {ai.provider !== 'none' && (
          <>
            <FieldRow label="Longitud máxima de respuesta" description="Tokens de salida por turno.">
              <Select className="w-32" value={ai.maxTokens} onChange={(e) => void update({ ai: { maxTokens: Number(e.target.value) } })}>
                {[2048, 4096, 8192, 16000, 32000, 64000].map((n) => (
                  <option key={n} value={n}>
                    {n.toLocaleString('es-ES')}
                  </option>
                ))}
              </Select>
            </FieldRow>
            <div className="flex items-center gap-3 py-3.5">
              <Button variant="outline" icon={<PlugZap size={15} />} loading={testing} onClick={() => void test()} data-testid="ai-test">
                Probar conexión
              </Button>
              {result && (
                <span className="flex min-w-0 items-center gap-1.5 truncate text-xs text-accent">
                  <CheckCircle2 size={14} /> {result}
                </span>
              )}
            </div>
          </>
        )}
      </SettingsCard>
    </>
  )
}

function MicTester({ deviceId }: { deviceId: string }) {
  const [level, setLevel] = useState(0)
  const [on, setOn] = useState(false)
  const cleanup = useRef<() => void>(() => undefined)
  useEffect(() => () => cleanup.current(), [])
  const toggle = async () => {
    if (on) {
      cleanup.current()
      setOn(false)
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined } })
      const ctx = new AudioContext()
      const analyser = ctx.createAnalyser()
      ctx.createMediaStreamSource(stream).connect(analyser)
      const data = new Float32Array(analyser.fftSize)
      let raf = 0
      const tick = () => {
        analyser.getFloatTimeDomainData(data)
        let s = 0
        for (const v of data) s += v * v
        setLevel(Math.min(1, Math.sqrt(s / data.length) * 8))
        raf = requestAnimationFrame(tick)
      }
      tick()
      cleanup.current = () => {
        cancelAnimationFrame(raf)
        stream.getTracks().forEach((t) => t.stop())
        void ctx.close()
        setLevel(0)
      }
      setOn(true)
      window.setTimeout(() => {
        cleanup.current()
        setOn(false)
      }, 10_000)
    } catch (err) {
      notify('error', 'No se pudo abrir el micrófono', errorMessage(err))
    }
  }
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 w-40 overflow-hidden rounded-full bg-white/8">
        <div className="h-full rounded-full bg-accent transition-[width] duration-75" style={{ width: `${level * 100}%` }} />
      </div>
      <Button size="sm" variant={on ? 'primary' : 'secondary'} icon={<Mic size={13} />} onClick={() => void toggle()}>
        {on ? 'Detener' : 'Probar'}
      </Button>
    </div>
  )
}

const WAKE_STATUS_TEXT: Record<WakeStatus, string> = {
  off: 'Desactivado',
  loading: 'Cargando el reconocedor local…',
  listening: 'Escuchando la palabra clave',
  paused: 'En pausa mientras Eduardo habla o graba',
  command: 'Escuchando tu orden',
  error: 'No disponible'
}

/** Activación con "Oye Edward": exige consentimiento explícito antes de abrir el micrófono de forma continua. */
function WakeWordRow() {
  const enabled = useSettings((s) => s.settings.voice.wakeWordEnabled)
  const update = useSettings((s) => s.update)
  const { status, error } = useWakeWord()
  const [consent, setConsent] = useState(false)
  return (
    <>
      <FieldRow
        label={
          <span className="flex items-center gap-2">
            Activación con "Oye Edward"
            {enabled && <Badge tone={status === 'error' ? 'danger' : 'accent'}>{WAKE_STATUS_TEXT[status]}</Badge>}
          </span>
        }
        description={
          <>
            Di <strong>"Oye Edward"</strong> en cualquier momento y Eduardo te escuchará, aunque la ventana esté en segundo plano.
            La palabra clave se reconoce <strong>sólo en tu PC</strong>: no se envía audio a ningún sitio hasta que la dices.
            {error && <span className="mt-1 block text-danger">{error}</span>}
          </>
        }
      >
        <Switch
          checked={enabled}
          label="Oye Edward"
          onChange={(v) => (v ? setConsent(true) : void update({ voice: { wakeWordEnabled: false } }))}
        />
      </FieldRow>
      <Modal
        open={consent}
        onClose={() => setConsent(false)}
        title='¿Activar "Oye Edward"?'
        footer={
          <>
            <Button variant="ghost" onClick={() => setConsent(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              data-testid="wake-consent"
              onClick={() => {
                setConsent(false)
                void update({ voice: { wakeWordEnabled: true } })
              }}
            >
              Sí, activar
            </Button>
          </>
        }
      >
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed text-muted">
          <li>El micrófono quedará abierto mientras EDWARD esté en marcha, para poder oír "Oye Edward".</li>
          <li>
            Ese audio se analiza <strong className="text-fg">únicamente en tu ordenador</strong> con un reconocedor local. No se graba ni se envía.
          </li>
          <li>Tras la palabra clave, tu orden se transcribe con tu proveedor de voz (o en local si no tienes ninguno).</li>
          <li>
            Verás siempre el indicador <strong className="text-accent">Esperando "Oye Edward"</strong> en la barra superior; púlsalo para desactivarlo al instante.
          </li>
        </ul>
      </Modal>
    </>
  )
}

function ElevenLabsSettings() {
  const { settings, update } = useSettings()
  const v = settings.voice
  const [voices, setVoices] = useState<ElevenVoice[]>([])
  const [loading, setLoading] = useState(false)
  const configured = useSecrets((s) => !!s.keys.elevenlabs_api_key)

  const load = async (quiet = false) => {
    setLoading(true)
    try {
      const list = await api.voice.listVoices()
      setVoices(list)
      if (!v.elevenVoiceId && list[0]) void update({ voice: { elevenVoiceId: list[0].id } })
    } catch (err) {
      if (!quiet) notify('error', 'No se pudieron cargar las voces', errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (configured) void load(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configured])

  return (
    <>
      <SecretField
        secretKey="elevenlabs_api_key"
        label="Clave de API de ElevenLabs"
        placeholder="sk_…"
        help={
          <>
            Crea una cuenta gratuita en <ExternalLinkText href="https://elevenlabs.io/app/settings/api-keys">elevenlabs.io</ExternalLinkText> → API Keys. El plan gratuito incluye unos 10.000 caracteres al mes.
          </>
        }
      />
      <FieldRow label="Voz" description="Todas hablan español con naturalidad.">
        <div className="flex gap-2">
          <Select className="w-72" value={v.elevenVoiceId} disabled={!voices.length} onChange={(e) => void update({ voice: { elevenVoiceId: e.target.value } })}>
            {!voices.length && <option value="">{configured ? 'Pulsa ↻ para cargar las voces' : 'Guarda primero la clave'}</option>}
            {voices.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
                {x.description ? ` — ${x.description}` : ''}
              </option>
            ))}
          </Select>
          <Button size="icon" variant="ghost" title="Cargar voces" disabled={!configured} loading={loading} onClick={() => void load()}>
            <RefreshCw size={15} />
          </Button>
        </div>
      </FieldRow>
      <FieldRow label="Calidad">
        <Segmented
          value={v.elevenModel}
          onChange={(x) => void update({ voice: { elevenModel: x } })}
          options={[
            { value: 'eleven_flash_v2_5', label: 'Rápida' },
            { value: 'eleven_multilingual_v2', label: 'Máxima calidad' }
          ]}
        />
      </FieldRow>
    </>
  )
}

export function VoiceSection() {
  const { settings, update } = useSettings()
  const v = settings.voice
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [rate, setRate] = useState(v.rate)
  const [pitch, setPitch] = useState(v.pitch)
  const [volume, setVolume] = useState(v.volume)

  useEffect(() => {
    void navigator.mediaDevices.enumerateDevices().then((d) => setMics(d.filter((x) => x.kind === 'audioinput')))
    const loadVoices = () => setVoices(speechSynthesis.getVoices())
    loadVoices()
    speechSynthesis.addEventListener('voiceschanged', loadVoices)
    return () => speechSynthesis.removeEventListener('voiceschanged', loadVoices)
  }, [])

  return (
    <>
      <SettingsCard title="Reconocimiento de voz" description="Tu voz se graba sólo mientras el botón Hablar está activo y se envía al proveedor elegido para transcribirla.">
        <FieldRow label="Proveedor de transcripción">
          <Segmented
            value={v.sttProvider}
            onChange={(x) => void update({ voice: { sttProvider: x } })}
            options={[
              { value: 'none', label: 'Desactivado' },
              { value: 'openai', label: 'OpenAI' },
              { value: 'groq', label: 'Groq (Whisper)' }
            ]}
          />
        </FieldRow>
        {v.sttProvider === 'openai' && <SecretField secretKey="openai_api_key" label="Clave de API de OpenAI" placeholder="sk-…" />}
        {v.sttProvider === 'groq' && (
          <SecretField secretKey="groq_api_key" label="Clave de API de Groq" placeholder="gsk_…" help={<>Gratuita en <ExternalLinkText href="https://console.groq.com/keys">console.groq.com</ExternalLinkText>.</>} />
        )}
        <FieldRow label="Idioma hablado">
          <Select className="w-44" value={v.sttLanguage} onChange={(e) => void update({ voice: { sttLanguage: e.target.value } })}>
            <option value="es">Español</option>
            <option value="en">English</option>
            <option value="">Detectar automáticamente</option>
          </Select>
        </FieldRow>
        <FieldRow label="Micrófono">
          <Select className="w-72" value={v.inputDeviceId} onChange={(e) => void update({ voice: { inputDeviceId: e.target.value } })}>
            <option value="">Predeterminado del sistema</option>
            {mics.map((m, i) => (
              <option key={m.deviceId || i} value={m.deviceId}>
                {m.label || `Micrófono ${i + 1}`}
              </option>
            ))}
          </Select>
        </FieldRow>
        <FieldRow label="Nivel del micrófono" description="Comprueba que te escucha (10 s).">
          <MicTester deviceId={v.inputDeviceId} />
        </FieldRow>
        <FieldRow label="Detener al dejar de hablar" description="Corta la grabación tras ~1,5 s de silencio.">
          <Switch checked={v.silenceAutoStop} onChange={(x) => void update({ voice: { silenceAutoStop: x } })} label="Auto stop" />
        </FieldRow>
        <FieldRow label="Enviar la transcripción automáticamente" description="Si lo desactivas, el texto se coloca en el chat para revisarlo.">
          <Switch checked={v.autoSendTranscript} onChange={(x) => void update({ voice: { autoSendTranscript: x } })} label="Auto envío" />
        </FieldRow>
        <WakeWordRow />
      </SettingsCard>
      <SettingsCard title="ElevenLabs — voz natural" description="Pega aquí tu clave de ElevenLabs. Al guardarla, Eduardo empieza a hablar con esa voz automáticamente.">
        <ElevenLabsSettings />
      </SettingsCard>
      <SettingsCard title="Voz de Eduardo">
        <FieldRow label="Motor de voz" description="ElevenLabs suena como una persona real (plan gratuito disponible). Las voces de Windows funcionan sin conexión pero suenan robóticas.">
          <Segmented
            value={v.ttsEngine}
            onChange={(x) => void update({ voice: { ttsEngine: x } })}
            options={[
              { value: 'off', label: 'Sin voz' },
              { value: 'system', label: 'Windows' },
              { value: 'elevenlabs', label: 'ElevenLabs' },
              { value: 'openai', label: 'OpenAI' }
            ]}
          />
        </FieldRow>
        {v.ttsEngine === 'system' && (
          <FieldRow label="Voz del sistema">
            <Select className="w-72" value={v.systemVoice} onChange={(e) => void update({ voice: { systemVoice: e.target.value } })}>
              <option value="">Automática (según idioma)</option>
              {voices.map((x) => (
                <option key={x.name} value={x.name}>
                  {x.name} ({x.lang})
                </option>
              ))}
            </Select>
          </FieldRow>
        )}
        {v.ttsEngine === 'openai' && (
          <>
            <SecretField secretKey="openai_api_key" label="Clave de API de OpenAI" placeholder="sk-…" />
            <FieldRow label="Voz de OpenAI">
              <Select className="w-44" value={v.openaiVoice} onChange={(e) => void update({ voice: { openaiVoice: e.target.value } })}>
                {['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse'].map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </Select>
            </FieldRow>
          </>
        )}
        <FieldRow label="Velocidad" description={`${rate.toFixed(2)}×`}>
          <div className="w-48">
            <Slider value={rate} min={0.5} max={2} step={0.05} onChange={setRate} onCommit={(x) => void update({ voice: { rate: x } })} label="Velocidad" />
          </div>
        </FieldRow>
        {v.ttsEngine === 'system' && (
          <FieldRow label="Tono" description={pitch.toFixed(2)}>
            <div className="w-48">
              <Slider value={pitch} min={0} max={2} step={0.05} onChange={setPitch} onCommit={(x) => void update({ voice: { pitch: x } })} label="Tono" />
            </div>
          </FieldRow>
        )}
        <FieldRow label="Volumen" description={`${Math.round(volume * 100)}%`}>
          <div className="w-48">
            <Slider value={volume} min={0} max={1} step={0.05} onChange={setVolume} onCommit={(x) => void update({ voice: { volume: x } })} label="Volumen" />
          </div>
        </FieldRow>
        <FieldRow label="Responder en voz alta a los mensajes de voz">
          <Switch checked={v.autoSpeak} onChange={(x) => void update({ voice: { autoSpeak: x } })} label="Responder en voz" />
        </FieldRow>
        <div className="py-3.5">
          <Button icon={<Volume2 size={15} />} onClick={() => void voice.speak(`Hola, soy ${settings.assistant.name}. Así sueno ahora mismo.`)} disabled={v.ttsEngine === 'off'}>
            Probar voz
          </Button>
        </div>
      </SettingsCard>
    </>
  )
}
