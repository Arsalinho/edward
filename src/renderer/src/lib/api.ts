import type { EdwardApi } from '@shared/api'

/** Acceso tipado a la API expuesta por el preload. */
export const api: EdwardApi = window.edward

export const isMac = api.platform === 'darwin'

/** Etiqueta de atajo según el sistema: "Ctrl+K" en Windows, "⌘K" en Mac. */
export function shortcutLabel(s: string): string {
  return isMac ? s.replace(/Ctrl\+/g, '⌘').replace(/Shift\+/g, '⇧') : s
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  return String(err)
}
