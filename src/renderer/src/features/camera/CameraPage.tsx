import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Camera, CameraOff, Download, FlipHorizontal, MessageCircle, ShieldCheck } from 'lucide-react'
import { errorMessage } from '../../lib/api'
import { cn } from '../../lib/utils'
import { notify } from '../../stores/notificationStore'
import { useSettings } from '../../stores/settingsStore'
import { useUi } from '../../stores/uiStore'
import { useChat } from '../../stores/chatStore'
import { Panel, PageHeader, PanelHeader } from '../../components/ui/Panel'
import { Button } from '../../components/ui/Button'
import { Select, Switch } from '../../components/ui/Field'
import { ErrorState } from '../../components/ui/Feedback'
import { Modal } from '../../components/ui/Modal'

/**
 * Cámara opcional. Nunca se activa sola: requiere pulsar "Activar cámara" y
 * confirmar. No se graba nada; las capturas sólo se guardan si el usuario lo pide.
 */
export default function CameraPage() {
  const deviceSetting = useSettings((s) => s.settings.camera.deviceId)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [deviceId, setDeviceId] = useState(deviceSetting)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [consentOpen, setConsentOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mirror, setMirror] = useState(true)
  const [starting, setStarting] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const setCameraActive = useUi((s) => s.setCameraActive)

  const refreshDevices = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices()
      setDevices(all.filter((d) => d.kind === 'videoinput'))
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])

  useEffect(() => {
    void refreshDevices()
    navigator.mediaDevices.addEventListener('devicechange', refreshDevices)
    return () => navigator.mediaDevices.removeEventListener('devicechange', refreshDevices)
  }, [refreshDevices])

  const stop = useCallback(() => {
    setStream((s) => {
      s?.getTracks().forEach((t) => t.stop())
      return null
    })
    setCameraActive(false)
  }, [setCameraActive])

  // Al salir de la sección, la cámara se apaga siempre.
  useEffect(() => stop, [stop])

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream
  }, [stream])

  const start = async (id = deviceId) => {
    setConsentOpen(false)
    setStarting(true)
    setError(null)
    try {
      stream?.getTracks().forEach((t) => t.stop())
      const s = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: id ? { exact: id } : undefined, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false
      })
      s.getVideoTracks()[0]?.addEventListener('ended', stop)
      setStream(s)
      setCameraActive(true)
      void refreshDevices()
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Windows bloqueó el acceso a la cámara. Revisa Configuración → Privacidad y seguridad → Cámara.'
          : err instanceof DOMException && err.name === 'NotReadableError'
            ? 'La cámara está siendo usada por otra aplicación.'
            : err instanceof DOMException && err.name === 'NotFoundError'
              ? 'No se encontró ninguna cámara.'
              : errorMessage(err)
      setError(msg)
    } finally {
      setStarting(false)
    }
  }

  const capture = (): string | null => {
    const v = videoRef.current
    if (!v || !v.videoWidth) return null
    const canvas = document.createElement('canvas')
    canvas.width = v.videoWidth
    canvas.height = v.videoHeight
    const ctx = canvas.getContext('2d')!
    if (mirror) {
      ctx.translate(canvas.width, 0)
      ctx.scale(-1, 1)
    }
    ctx.drawImage(v, 0, 0)
    return canvas.toDataURL('image/jpeg', 0.9)
  }

  const saveSnapshot = async () => {
    const data = capture()
    if (!data) return
    try {
      const a = document.createElement('a')
      a.href = data
      a.download = `EDWARD-captura-${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`
      a.click()
    } catch (err) {
      notify('error', 'No se pudo guardar', errorMessage(err))
    }
  }

  const sendToEduardo = async () => {
    const data = capture()
    if (!data) return
    const base64 = data.split(',')[1] ?? ''
    useUi.getState().navigate('chat')
    await useChat.getState().send('¿Qué ves en esta imagen de mi cámara?', [
      { id: crypto.randomUUID(), name: 'camara.jpg', mimeType: 'image/jpeg', size: Math.round(base64.length * 0.75), kind: 'image', data: base64 }
    ])
  }

  const active = !!stream
  return (
    <div className="flex h-full flex-col overflow-y-auto px-8 pt-6 pb-6">
      <PageHeader eyebrow="Opcional" title="Cámara" subtitle="Vista previa local. Nada se graba ni se envía sin que lo pidas." />
      <div className="grid min-h-0 flex-1 gap-5 xl:grid-cols-[1fr_320px]">
        <Panel className={cn('relative flex min-h-[420px] items-center justify-center overflow-hidden', active && 'ring-2 ring-[color-mix(in_srgb,var(--danger)_60%,transparent)]')}>
          {active ? (
            <>
              <video ref={videoRef} autoPlay playsInline muted className={cn('h-full w-full object-contain', mirror && '-scale-x-100')} data-testid="camera-video" />
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="absolute top-4 left-4 flex items-center gap-2 rounded-full bg-[color-mix(in_srgb,var(--danger)_85%,black)] px-3 py-1.5 text-xs font-bold text-white shadow-lg"
              >
                <span className="h-2 w-2 animate-pulse rounded-full bg-white" /> CÁMARA ACTIVA
              </motion.div>
            </>
          ) : (
            <div className="flex flex-col items-center gap-4 p-10 text-center">
              <div className="grid h-20 w-20 place-items-center rounded-3xl border border-line bg-[rgb(var(--accent-rgb)/0.06)] text-muted">
                <CameraOff size={34} />
              </div>
              <div className="font-display text-lg font-semibold">La cámara está apagada</div>
              <p className="max-w-sm text-sm text-muted">EDWARD nunca enciende la cámara por su cuenta. Actívala cuando la necesites y se apagará al salir de esta sección.</p>
              {error && <ErrorState message={error} />}
              <Button variant="primary" size="lg" icon={<Camera size={18} />} onClick={() => setConsentOpen(true)} loading={starting} disabled={!devices.length && !!error} data-testid="camera-enable">
                Activar cámara
              </Button>
            </div>
          )}
        </Panel>
        <div className="flex flex-col gap-5">
          <Panel>
            <PanelHeader icon={<Camera size={17} />} title="Dispositivo" subtitle={`${devices.length} cámaras detectadas`} />
            <div className="flex flex-col gap-4 px-5 pb-5">
              <Select
                value={deviceId}
                onChange={(e) => {
                  setDeviceId(e.target.value)
                  void useSettings.getState().update({ camera: { deviceId: e.target.value } })
                  if (active) void start(e.target.value)
                }}
              >
                <option value="">Predeterminada del sistema</option>
                {devices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Cámara ${i + 1}`}
                  </option>
                ))}
              </Select>
              {!devices.some((d) => d.label) && devices.length > 0 && <div className="text-xs text-faint">Los nombres aparecen tras activar la cámara por primera vez.</div>}
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2">
                  <FlipHorizontal size={15} className="text-accent" /> Efecto espejo
                </span>
                <Switch checked={mirror} onChange={setMirror} label="Efecto espejo" />
              </div>
              {active ? (
                <Button variant="danger" icon={<CameraOff size={16} />} onClick={stop} data-testid="camera-disable">
                  Apagar cámara
                </Button>
              ) : (
                <Button variant="primary" icon={<Camera size={16} />} onClick={() => setConsentOpen(true)}>
                  Activar cámara
                </Button>
              )}
            </div>
          </Panel>
          <Panel>
            <PanelHeader title="Acciones" subtitle="Sólo cuando tú lo pidas" />
            <div className="flex flex-col gap-2 px-5 pb-5">
              <Button icon={<Download size={15} />} disabled={!active} onClick={() => void saveSnapshot()}>
                Guardar una captura
              </Button>
              <Button icon={<MessageCircle size={15} />} disabled={!active} onClick={() => void sendToEduardo()}>
                Enseñársela a Eduardo
              </Button>
              <div className="mt-1 flex items-start gap-2 text-xs leading-relaxed text-faint">
                <ShieldCheck size={14} className="mt-0.5 shrink-0 text-accent" />
                No se graba vídeo. "Enseñársela a Eduardo" envía una sola imagen a tu proveedor de IA.
              </div>
            </div>
          </Panel>
        </div>
      </div>
      <Modal
        open={consentOpen}
        onClose={() => setConsentOpen(false)}
        title="¿Activar la cámara?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConsentOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void start()} data-testid="camera-consent">
              Sí, activar
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted">
          Se encenderá tu webcam para mostrar una vista previa en esta pantalla. Verás el indicador <strong className="text-danger">CÁMARA ACTIVA</strong> mientras esté encendida y se apagará al salir de la sección.
        </p>
      </Modal>
    </div>
  )
}
