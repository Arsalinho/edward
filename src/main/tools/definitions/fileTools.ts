import fs from 'node:fs'
import path from 'node:path'
import { app, shell } from 'electron'
import { z } from 'zod'
import type { KnownFolder } from '../../../shared/types'
import { matchScore, normalizeText } from '../../../shared/text'
import { isExecutablePath } from '../../editor/pathGuard'
import { searchFiles } from '../../windows/fileSearch'
import { defineTool, deniedMessage, fail, ok } from '../types'

const KNOWN: Record<KnownFolder, Parameters<typeof app.getPath>[0]> = {
  desktop: 'desktop',
  documents: 'documents',
  downloads: 'downloads',
  pictures: 'pictures',
  music: 'music',
  videos: 'videos',
  home: 'home'
}

const KNOWN_ALIASES: Record<string, KnownFolder> = {
  escritorio: 'desktop',
  desktop: 'desktop',
  documentos: 'documents',
  'mis documentos': 'documents',
  documents: 'documents',
  descargas: 'downloads',
  downloads: 'downloads',
  imagenes: 'pictures',
  fotos: 'pictures',
  pictures: 'pictures',
  musica: 'music',
  music: 'music',
  videos: 'videos',
  usuario: 'home',
  'carpeta personal': 'home',
  home: 'home'
}

export function knownFolderPath(folder: KnownFolder): string {
  return app.getPath(KNOWN[folder])
}

export function resolveKnownFolder(name: string): KnownFolder | undefined {
  const n = normalizeText(name).replace(/^(la |mi |mis |carpeta de |carpeta )/g, '').trim()
  return KNOWN_ALIASES[n]
}

export const openFolder = defineTool({
  name: 'open_folder',
  description:
    'Abre una carpeta en el Explorador de archivos. Acepta carpetas conocidas (escritorio, documentos, descargas, imágenes, música, vídeos), el nombre de una carpeta de proyectos configurada por el usuario, o una ruta absoluta existente.',
  schema: z.object({ folder: z.string().min(1).max(400) }).strict(),
  label: (i) => `Abriendo la carpeta ${i.folder}`,
  async execute(input, ctx) {
    let target: string | undefined
    const known = resolveKnownFolder(input.folder)
    if (known) target = knownFolderPath(known)
    if (!target) {
      const projects = ctx.services.settings.get().files.projectFolders
      const best = projects
        .map((p) => ({ p, s: matchScore(input.folder.replace(/^(mi |la )?carpeta (de )?/i, ''), p.name) }))
        .sort((a, b) => b.s - a.s)[0]
      if (best && best.s >= 0.7) target = best.p.path
      // "mi carpeta de proyectos" con una única carpeta de proyectos configurada.
      if (!target && /^proyectos?$/i.test(normalizeText(input.folder)) && projects.length === 1) {
        target = projects[0].path
      }
    }
    if (!target && path.isAbsolute(input.folder)) target = input.folder
    if (!target) {
      const names = ctx.services.settings.get().files.projectFolders.map((p) => p.name)
      return fail(
        `No sé qué carpeta es "${input.folder}". ${names.length ? `Carpetas de proyectos configuradas: ${names.join(', ')}.` : 'Puedes configurar tus carpetas de proyectos en Ajustes → Windows.'}`
      )
    }
    if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) return fail(`La carpeta ${target} no existe.`)
    const auth = await ctx.authorize({
      category: 'open_folder',
      action: 'open_folder',
      target,
      title: 'Abrir carpeta',
      description: `Eduardo quiere abrir la carpeta ${target}.`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    const err = await shell.openPath(target)
    ctx.services.permissions.complete(auth.logId, !err, err || undefined)
    return err ? fail(`No se pudo abrir la carpeta: ${err}`) : ok(`Carpeta ${target} abierta.`)
  }
})

export const searchFilesTool = defineTool({
  name: 'search_files',
  description:
    'Busca archivos y carpetas por nombre en el PC del usuario (índice de Windows y carpetas de proyectos). Devuelve rutas reales.',
  schema: z.object({ query: z.string().min(2).max(80).describe('Parte del nombre del archivo') }).strict(),
  label: (i) => `Buscando "${i.query}"`,
  async execute(input, ctx) {
    const auth = await ctx.authorize({
      category: 'search_files',
      action: 'search_files',
      target: input.query,
      title: 'Buscar archivos',
      description: `Eduardo quiere buscar archivos que contengan "${input.query}".`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    const controller = new AbortController()
    ctx.signal.addEventListener('abort', () => controller.abort(), { once: true })
    ctx.services.permissions.trackRunning(auth.logId, controller)
    const s = ctx.services.settings.get().files
    try {
      const hits = await searchFiles(input.query, {
        extraRoots: [...s.projectFolders.map((p) => p.path), ...s.extraSearchRoots],
        signal: controller.signal,
        maxResults: 25
      })
      ctx.services.permissions.complete(auth.logId, true, `${hits.length} resultados`)
      if (!hits.length) return ok(`No encontré archivos que contengan "${input.query}".`, [])
      return ok(
        `Encontré ${hits.length} resultados.`,
        hits.map((h) => ({ name: h.name, path: h.path, folder: h.isDirectory, modified: new Date(h.modifiedAt).toISOString().slice(0, 10) }))
      )
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      ctx.services.permissions.complete(auth.logId, false, msg)
      return fail(`La búsqueda falló: ${msg}`)
    }
  }
})

export const openFile = defineTool({
  name: 'open_file',
  description:
    'Abre un archivo existente con su programa predeterminado de Windows (documentos, imágenes, proyectos…). No abre ejecutables ni scripts. Usa rutas obtenidas con search_files.',
  schema: z.object({ path: z.string().min(3).max(600) }).strict(),
  label: (i) => `Abriendo ${path.basename(i.path)}`,
  async execute(input, ctx) {
    const target = path.resolve(input.path)
    if (!fs.existsSync(target)) return fail('Ese archivo no existe.')
    if (fs.statSync(target).isDirectory()) return fail('Es una carpeta: usa open_folder.')
    if (isExecutablePath(target)) {
      return fail('Por seguridad no abro ejecutables ni scripts. Si es una aplicación, usa open_app.')
    }
    const auth = await ctx.authorize({
      category: 'open_file',
      action: 'open_file',
      target,
      title: 'Abrir archivo',
      description: `Eduardo quiere abrir ${path.basename(target)} con su programa predeterminado.`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    const err = await shell.openPath(target)
    ctx.services.permissions.complete(auth.logId, !err, err || undefined)
    return err ? fail(`No se pudo abrir: ${err}`) : ok(`${path.basename(target)} abierto.`)
  }
})

export const revealFile = defineTool({
  name: 'show_in_folder',
  description: 'Muestra un archivo seleccionado en su carpeta del Explorador de archivos.',
  schema: z.object({ path: z.string().min(3).max(600) }).strict(),
  label: (i) => `Mostrando ${path.basename(i.path)}`,
  async execute(input, ctx) {
    const target = path.resolve(input.path)
    if (!fs.existsSync(target)) return fail('Esa ruta no existe.')
    const auth = await ctx.authorize({
      category: 'open_folder',
      action: 'show_in_folder',
      target,
      title: 'Mostrar en carpeta',
      description: `Eduardo quiere mostrar ${path.basename(target)} en el Explorador.`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    shell.showItemInFolder(target)
    ctx.services.permissions.complete(auth.logId, true)
    return ok('Archivo mostrado en el Explorador.')
  }
})
