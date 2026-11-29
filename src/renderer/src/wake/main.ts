/**
 * Motor de "Oye Edward" (ventana oculta y aislada).
 *
 * Vosk (Kaldi compilado a WebAssembly con Emscripten) genera código con `new Function`,
 * así que necesita una CSP con 'unsafe-eval'. Por eso vive aquí, separado de la interfaz
 * principal: esta ventana no tiene acceso a claves, conversaciones ni ajustes; sólo recibe
 * el micrófono y avisa cuando oye la frase. Todo el audio se procesa en el PC.
 */
import { createModel, type KaldiRecognizer, type Model } from 'vosk-browser'
import { isWakePhrase, WAKE_GRAMMAR } from '@shared/wakePhrase'
import type { WakeControl, WakeEvent, WakeStatus } from '@shared/wake'

interface Bridge {
  onControl(cb: (msg: WakeControl) => void): void
  emit(msg: WakeEvent): void
}
interface RecognizerMessage {
  result: { text?: string; partial?: string }
}

const bridge = (window as unknown as { edwardWakeBridge: Bridge }).edwardWakeBridge
const MODEL_URL = 'edward-asset://models/vosk-es.tar.gz'
const COMMAND_TIMEOUT_MS = 8000

let model: Model | null = null
let modelPromise: Promise<Model> | null = null
let status: WakeStatus = 'off'
let stream: MediaStream | null = null
let ctx: AudioContext | null = null
let processor: ScriptProcessorNode | null = null
let wakeRec: KaldiRecognizer | null = null
let commandRec: KaldiRecognizer | null = null
let lastTrigger = 0
let commandTimer = 0

function setStatus(s: WakeStatus, error?: string): void {
  status = s
  bridge.emit({ type: 'status', status: s, error })
}

function loadModel(): Promise<Model> {
  if (model) return Promise.resolve(model)
  modelPromise ??= createModel(MODEL_URL, -1).then((m) => (model = m))
  return modelPromise
}

function release(): void {
  window.clearTimeout(commandTimer)
  if (processor) processor.onaudioprocess = null
  processor?.disconnect()
  processor = null
  wakeRec?.remove()
  wakeRec = null
  commandRec?.remove()
  commandRec = null
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  void ctx?.close().catch(() => undefined)
  ctx = null
}

async function start(deviceId: string): Promise<void> {
  if (status !== 'off' && status !== 'error') return
  setStatus('loading')
  try {
    const m = await loadModel()
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    })
    // Pudo desactivarse mientras se cargaba el modelo o se pedía el micrófono.
    if ((status as WakeStatus) !== 'loading') return release()
    ctx = new AudioContext()
    const source = ctx.createMediaStreamSource(stream)
    const rec = new m.KaldiRecognizer(ctx.sampleRate, JSON.stringify(WAKE_GRAMMAR))
    const onText = ((msg: RecognizerMessage) => {
      const text = msg.result.partial ?? msg.result.text ?? ''
      if (status === 'listening' && isWakePhrase(text)) {
        const now = performance.now()
        if (now - lastTrigger < 2500) return
        lastTrigger = now
        rec.retrieveFinalResult()
        setStatus('paused')
        bridge.emit({ type: 'detected' })
      }
    }) as never
    rec.on('partialresult', onText)
    rec.on('result', onText)
    wakeRec = rec
    processor = ctx.createScriptProcessor(4096, 1, 1)
    processor.onaudioprocess = (e) => {
      if (status === 'listening') wakeRec?.acceptWaveform(e.inputBuffer)
      else if (status === 'command') commandRec?.acceptWaveform(e.inputBuffer)
    }
    source.connect(processor)
    const mute = ctx.createGain()
    mute.gain.value = 0
    processor.connect(mute).connect(ctx.destination)
    setStatus('listening')
  } catch (err) {
    release()
    const msg =
      err instanceof DOMException && err.name === 'NotAllowedError'
        ? 'Windows bloqueó el micrófono. Revisa Configuración → Privacidad → Micrófono.'
        : err instanceof Error
          ? err.message
          : String(err)
    setStatus('error', msg)
  }
}

/** Escucha y transcribe en local la orden que sigue a "Oye Edward". */
function listenCommand(): void {
  if (!model || !ctx) return
  const rec = new model.KaldiRecognizer(ctx.sampleRate)
  commandRec = rec
  let heard = ''
  const finish = () => {
    window.clearTimeout(commandTimer)
    if (commandRec !== rec) return
    commandRec = null
    rec.remove()
    bridge.emit({ type: 'command-result', text: heard.trim() })
    setStatus('listening')
  }
  rec.on('result', ((msg: RecognizerMessage) => {
    heard = msg.result.text ?? ''
    if (heard.trim()) finish()
  }) as never)
  rec.on('partialresult', ((msg: RecognizerMessage) => {
    if (msg.result.partial) heard = msg.result.partial
  }) as never)
  setStatus('command')
  commandTimer = window.setTimeout(finish, COMMAND_TIMEOUT_MS)
}

async function recognize(id: string, samples: number[], rate: number): Promise<void> {
  try {
    const m = await loadModel()
    const rec = new m.KaldiRecognizer(rate, JSON.stringify(WAKE_GRAMMAR))
    const texts: string[] = []
    const finished = new Promise<void>((resolve) => {
      rec.on('result', ((msg: RecognizerMessage) => {
        if (msg.result.text) texts.push(msg.result.text)
      }) as never)
      window.setTimeout(resolve, 2500)
    })
    const data = Float32Array.from(samples)
    for (let i = 0; i < data.length; i += 4096) rec.acceptWaveformFloat(data.subarray(i, i + 4096), rate)
    rec.retrieveFinalResult()
    await finished
    rec.remove()
    bridge.emit({ type: 'recognized', id, text: texts.join(' ').trim() })
  } catch (err) {
    bridge.emit({ type: 'recognized', id, text: '', error: err instanceof Error ? err.message : String(err) })
  }
}

bridge.onControl((msg) => {
  switch (msg.type) {
    case 'start':
      void start(msg.deviceId)
      break
    case 'stop':
      release()
      setStatus('off')
      break
    case 'pause':
      if (status === 'listening') setStatus('paused')
      break
    case 'resume':
      if (status === 'paused') {
        wakeRec?.retrieveFinalResult()
        setStatus('listening')
      }
      break
    case 'command':
      listenCommand()
      break
    case 'recognize':
      void recognize(msg.id, msg.samples, msg.rate)
      break
  }
})
