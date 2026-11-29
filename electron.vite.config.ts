import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const alias = {
  '@shared': resolve('src/shared'),
  '@main': resolve('src/main'),
  '@renderer': resolve('src/renderer/src')
}

/**
 * Inyecta la Content-Security-Policy. En desarrollo se relaja para permitir
 * el HMR de Vite; en producción es estricta: todo el tráfico de red pasa por
 * el proceso principal, así que el renderer no necesita conectarse a nada.
 *
 * wake.html (ventana oculta de "Oye Edward") es la única página con 'unsafe-eval':
 * el reconocedor Vosk (Emscripten/embind) genera funciones en tiempo de ejecución.
 * Esa ventana no tiene acceso a la API de EDWARD, sólo a su canal de eventos.
 */
function cspPlugin(): Plugin {
  return {
    name: 'edward-csp',
    transformIndexHtml(html, ctx) {
      const dev = !!ctx.server
      const isWake = /wake\.html$/.test(ctx.filename ?? ctx.path ?? '')
      const scripts = isWake
        ? "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'" + (dev ? " 'unsafe-inline'" : '')
        : dev
          ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
          : "script-src 'self' 'wasm-unsafe-eval'"
      const policy = [
        "default-src 'self'",
        scripts,
        "style-src 'self' 'unsafe-inline'",
        isWake ? "img-src 'none'" : "img-src 'self' data: blob: https://i.scdn.co https://*.spotifycdn.com https://i.ytimg.com https://*.ggpht.com",
        "media-src 'self' blob: mediastream: data:",
        "font-src 'self' data:",
        "worker-src 'self' blob:",
        // edward-asset: modelo de reconocimiento de "Oye Edward" servido por la propia app.
        dev ? "connect-src 'self' edward-asset: ws://localhost:* http://localhost:*" : "connect-src 'self' edward-asset:",
        "object-src 'none'",
        "base-uri 'none'",
        "frame-src 'none'"
      ].join('; ')
      return html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${policy}" />`)
    }
  }
}

export default defineConfig({
  main: {
    resolve: { alias },
    build: {
      externalizeDeps: true,
      rollupOptions: {
        input: { index: resolve('src/main/index.ts') }
      }
    }
  },
  preload: {
    resolve: { alias },
    build: {
      // El preload se ejecuta con sandbox: debe ser CommonJS y autocontenido.
      externalizeDeps: false,
      rollupOptions: {
        input: { index: resolve('src/preload/index.ts'), wake: resolve('src/preload/wake.ts') },
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: {
    root: resolve('src/renderer'),
    resolve: { alias },
    plugins: [react(), tailwindcss(), cspPlugin()],
    // Modelos 3D exportados desde Blender (assets-src/eduardo.blend).
    assetsInclude: ['**/*.glb'],
    build: {
      rollupOptions: {
        input: { index: resolve('src/renderer/index.html'), wake: resolve('src/renderer/wake.html') }
      },
      chunkSizeWarningLimit: 6000
    },
    worker: { format: 'es' }
  }
})
