import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { BrowserWindow, ipcMain } from 'electron'
import { z } from 'zod'
import { WAKE_CHANNELS, type WakeControl, type WakeEvent } from '../../shared/wake'
import { createLogger } from '../infra/logger'
import { devServerUrl } from '../window/mainWindow'

const here = path.dirname(fileURLToPath(import.meta.url))
const log = createLogger('wake')

const eventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('status'), status: z.enum(['off', 'loading', 'listening', 'paused', 'command', 'error']), error: z.string().max(500).optional() }),
  z.object({ type: z.literal('detected') }),
  z.object({ type: z.literal('command-result'), text: z.string().max(2000) }),
  z.object({ type: z.literal('recognized'), id: z.string().max(64), text: z.string().max(2000), error: z.string().max(500).optional() })
])

/**
 * Ventana oculta que ejecuta el reconocedor local de "Oye Edward" (Vosk).
 * Está aislada de la interfaz principal: sin acceso a la API de EDWARD, sólo un canal
 * de control de entrada y un canal de eventos de salida validado con Zod.
 */
export class WakeWindow {
  private win: BrowserWindow | null = null
  private ready: Promise<BrowserWindow> | null = null
  private pending = new Map<string, (text: string, error?: string) => void>()

  constructor(private readonly onEvent: (e: WakeEvent) => void) {
    ipcMain.on(WAKE_CHANNELS.event, (event, raw) => {
      if (!this.win || event.sender.id !== this.win.webContents.id) return
      const parsed = eventSchema.safeParse(raw)
      if (!parsed.success) return
      const msg = parsed.data
      if (msg.type === 'recognized') {
        this.pending.get(msg.id)?.(msg.text, msg.error)
        this.pending.delete(msg.id)
        return
      }
      if (msg.type === 'status' && msg.error) log.warn('Oye Edward:', msg.error)
      this.onEvent(msg)
    })
  }

  get webContentsId(): number | undefined {
    return this.win?.webContents.id
  }

  private ensure(): Promise<BrowserWindow> {
    if (this.win && !this.win.isDestroyed() && this.ready) return this.ready
    const win = new BrowserWindow({
      show: false,
      width: 320,
      height: 200,
      skipTaskbar: true,
      title: 'EDWARD · Oye Edward',
      webPreferences: {
        preload: path.join(here, '../preload/wake.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        // Debe seguir procesando audio con EDWARD minimizado o en segundo plano.
        backgroundThrottling: false
      }
    })
    this.win = win
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.on('closed', () => {
      this.win = null
      this.ready = null
      this.onEvent({ type: 'status', status: 'off' })
    })
    const dev = devServerUrl()
    this.ready = (dev ? win.loadURL(`${dev}/wake.html`) : win.loadFile(path.join(here, '../renderer/wake.html'))).then(() => win)
    return this.ready
  }

  async send(ctrl: WakeControl): Promise<void> {
    if (ctrl.type === 'stop') {
      if (this.win && !this.win.isDestroyed()) this.win.destroy()
      this.win = null
      this.ready = null
      this.onEvent({ type: 'status', status: 'off' })
      return
    }
    const win = await this.ensure()
    win.webContents.send(WAKE_CHANNELS.control, ctrl)
  }

  /** Reconoce audio en memoria con la gramática de la palabra clave (pruebas automáticas). */
  async recognize(samples: number[], rate: number): Promise<string> {
    const id = randomUUID()
    const result = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error('El reconocedor local no respondió'))
      }, 120_000)
      this.pending.set(id, (text, error) => {
        clearTimeout(timer)
        if (error) reject(new Error(error))
        else resolve(text)
      })
    })
    await this.send({ type: 'recognize', id, samples, rate })
    return result
  }

  dispose(): void {
    if (this.win && !this.win.isDestroyed()) this.win.destroy()
  }
}
