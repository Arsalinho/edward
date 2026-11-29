import fs from 'node:fs/promises'
import path from 'node:path'
import { app, protocol } from 'electron'

export const ASSET_SCHEME = 'edward-asset'

/**
 * Recursos grandes empaquetados con la app (modelo de reconocimiento de voz local).
 * Sólo se sirven los archivos de esta lista; nunca rutas arbitrarias.
 */
const ASSETS: Record<string, { file: string[]; type: string }> = {
  'models/vosk-es.tar.gz': { file: ['resources', 'models', 'vosk-es.tar.gz'], type: 'application/gzip' }
}

/** Debe llamarse antes de app.ready. Una URL fija permite que el modelo quede en caché entre arranques. */
export function registerAssetScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: ASSET_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
  ])
}

export function handleAssetProtocol(): void {
  protocol.handle(ASSET_SCHEME, async (request) => {
    const url = new URL(request.url)
    const asset = ASSETS[`${url.hostname}${url.pathname}`.replace(/\/+$/, '')]
    if (!asset) return new Response('No encontrado', { status: 404 })
    try {
      const data = await fs.readFile(path.join(app.getAppPath(), ...asset.file))
      return new Response(data, {
        headers: { 'Content-Type': asset.type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'max-age=31536000' }
      })
    } catch {
      return new Response('No disponible', { status: 404 })
    }
  })
}
