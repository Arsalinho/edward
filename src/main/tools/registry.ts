import { z } from 'zod'
import type { AiToolDefinition } from '../ai/types'
import type { ToolContext, ToolDefinition, ToolOutcome } from './types'
import { listApps, openApp } from './definitions/appTools'
import { openFile, openFolder, revealFile, searchFilesTool } from './definitions/fileTools'
import {
  mediaKey,
  spotifyControl,
  spotifyNowPlaying,
  spotifyPlay,
  youtubeControl,
  youtubePlay,
  youtubeSearch
} from './definitions/mediaTools'
import {
  closeWindowTool,
  focusWindowTool,
  getDateTime,
  getSystemInfoTool,
  listOpenWindows,
  minimizeWindowTool,
  navigate
} from './definitions/systemTools'
import { openUrl, webSearch } from './definitions/webTools'
import { createNote, forget, openEditor, recall, remember } from './definitions/workspaceTools'

/**
 * Catálogo cerrado de herramientas. La IA sólo puede invocar estas funciones,
 * con entradas validadas por Zod; no existe ninguna herramienta que ejecute
 * comandos arbitrarios.
 */
export const TOOLS: ToolDefinition[] = [
  getDateTime,
  getSystemInfoTool,
  navigate,
  listApps,
  openApp,
  openFolder,
  searchFilesTool,
  openFile,
  revealFile,
  openUrl,
  webSearch,
  listOpenWindows,
  focusWindowTool,
  minimizeWindowTool,
  closeWindowTool,
  mediaKey,
  spotifyControl,
  spotifyPlay,
  spotifyNowPlaying,
  youtubeSearch,
  youtubePlay,
  youtubeControl,
  openEditor,
  createNote,
  remember,
  recall,
  forget
] as ToolDefinition[]

const byName = new Map(TOOLS.map((t) => [t.name, t]))

export function getTool(name: string): ToolDefinition | undefined {
  return byName.get(name)
}

/** Definiciones en JSON Schema para enviarlas al proveedor de IA. */
export function toolDefinitionsForAi(): AiToolDefinition[] {
  return TOOLS.map((t) => {
    const schema = z.toJSONSchema(t.schema, { target: 'draft-7' }) as Record<string, unknown>
    delete schema.$schema
    return { name: t.name, description: t.description, inputSchema: schema }
  })
}

export interface ToolRunResult {
  outcome: ToolOutcome
  label: string
}

/** Valida y ejecuta una herramienta. Los errores se devuelven como resultados fallidos (nunca lanzan). */
export async function runTool(name: string, rawInput: unknown, ctx: ToolContext): Promise<ToolRunResult> {
  const tool = byName.get(name)
  if (!tool) return { label: name, outcome: { ok: false, message: `La herramienta "${name}" no existe.` } }
  const parsed = tool.schema.safeParse(rawInput ?? {})
  if (!parsed.success) {
    return {
      label: name,
      outcome: {
        ok: false,
        message: `Parámetros inválidos para ${name}: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'entrada'}: ${i.message}`).join('; ')}`
      }
    }
  }
  const label = tool.label(parsed.data)
  if (ctx.signal.aborted) return { label, outcome: { ok: false, message: 'Operación cancelada.' } }
  try {
    return { label, outcome: await tool.execute(parsed.data, ctx) }
  } catch (err) {
    return { label, outcome: { ok: false, message: err instanceof Error ? err.message : String(err) } }
  }
}
