/**
 * Preload de la ventana oculta de "Oye Edward". Sólo expone dos funciones:
 * recibir órdenes de control y emitir eventos de detección. Nada más.
 */
import { contextBridge, ipcRenderer } from 'electron'
import { WAKE_CHANNELS, type WakeControl, type WakeEvent } from '../shared/wake'

contextBridge.exposeInMainWorld('edwardWakeBridge', {
  onControl(cb: (msg: WakeControl) => void) {
    ipcRenderer.on(WAKE_CHANNELS.control, (_e, msg: WakeControl) => cb(msg))
  },
  emit(msg: WakeEvent) {
    ipcRenderer.send(WAKE_CHANNELS.event, msg)
  }
})
