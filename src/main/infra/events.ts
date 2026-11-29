import { BrowserWindow } from 'electron'
import type { EventChannel, EventPayloads } from '../../shared/api'

/** Envía un evento tipado a todas las ventanas del renderer. */
export function emit<E extends EventChannel>(event: E, payload: EventPayloads[E]): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && !win.webContents.isDestroyed() && win.webContents.getURL().length > 0) {
      win.webContents.send(event, payload)
    }
  }
}
