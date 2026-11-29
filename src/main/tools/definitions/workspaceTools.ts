import path from 'node:path'
import { z } from 'zod'
import { defineTool, deniedMessage, fail, ok } from '../types'

export const openEditor = defineTool({
  name: 'open_editor',
  description:
    'Abre el editor integrado de EDWARD. Opcionalmente abre un archivo de texto/código que esté dentro de las carpetas de trabajo del editor.',
  schema: z.object({ path: z.string().max(600).optional() }).strict(),
  label: (i) => (i.path ? `Abriendo ${path.basename(i.path)} en el editor` : 'Abriendo el editor'),
  async execute(input, ctx) {
    const auth = await ctx.authorize({
      category: 'editor',
      action: 'open_editor',
      target: input.path ?? 'Editor',
      title: 'Abrir editor',
      description: input.path ? `Eduardo quiere abrir ${input.path} en el editor.` : 'Eduardo quiere abrir el editor.'
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    ctx.services.ui.navigate('editor')
    if (input.path) {
      if (!ctx.services.editor.isAllowed(input.path)) {
        ctx.services.permissions.complete(auth.logId, false, 'Fuera del espacio de trabajo')
        return fail(
          'Abrí el editor, pero ese archivo está fuera de las carpetas de trabajo. El usuario puede añadir su carpeta desde el explorador del editor.'
        )
      }
      ctx.services.ui.openInEditor(path.resolve(input.path))
    }
    ctx.services.permissions.complete(auth.logId, true)
    return ok(input.path ? `Archivo abierto en el editor.` : 'Editor abierto.')
  }
})

export const createNote = defineTool({
  name: 'create_note',
  description:
    'Crea una nota Markdown nueva en la carpeta de notas de EDWARD con el título y contenido indicados, y la abre en el editor.',
  schema: z
    .object({
      title: z.string().min(1).max(80),
      content: z.string().max(50_000)
    })
    .strict(),
  label: (i) => `Creando la nota "${i.title}"`,
  async execute(input, ctx) {
    const auth = await ctx.authorize({
      category: 'editor',
      action: 'create_note',
      target: input.title,
      title: 'Crear nota',
      description: `Eduardo quiere crear la nota "${input.title}".`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    const file = await ctx.services.editor.createNote(input.title, input.content)
    ctx.services.ui.navigate('editor')
    ctx.services.ui.openInEditor(file)
    ctx.services.permissions.complete(auth.logId, true, file)
    return ok(`Nota creada: ${file}`, { path: file })
  }
})

export const remember = defineTool({
  name: 'remember',
  description:
    'Guarda un recuerdo duradero sobre el usuario (preferencias, datos útiles, proyectos, personas). Úsalo sólo con información estable que el usuario quiera que recuerdes. Nunca guardes contraseñas ni claves.',
  schema: z
    .object({
      content: z.string().min(3).max(500),
      category: z.enum(['preference', 'fact', 'person', 'project', 'other'])
    })
    .strict(),
  label: () => 'Guardando un recuerdo',
  async execute(input, ctx) {
    const privacy = ctx.services.settings.get().privacy
    if (!privacy.memoryEnabled || !privacy.aiCanWriteMemory) {
      return fail('El usuario desactivó que Eduardo guarde recuerdos (Ajustes → Privacidad).')
    }
    if (/(contraseña|password|passwd|api[ _-]?key|token|pin\b|tarjeta|iban|cvv)/i.test(input.content)) {
      return fail('No guardo contraseñas, claves ni datos bancarios.')
    }
    const auth = await ctx.authorize({
      category: 'memory_write',
      action: 'remember',
      target: input.content,
      title: 'Guardar recuerdo',
      description: `Eduardo quiere recordar: "${input.content}"`
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    const item = ctx.services.memory.create(input.content, input.category, 'assistant')
    ctx.services.permissions.complete(auth.logId, true)
    return ok('Recuerdo guardado.', { id: item.id })
  }
})

export const recall = defineTool({
  name: 'search_memory',
  description: 'Busca en los recuerdos guardados sobre el usuario.',
  schema: z.object({ query: z.string().min(1).max(200) }).strict(),
  label: () => 'Buscando en mis recuerdos',
  async execute(input, ctx) {
    if (!ctx.services.settings.get().privacy.memoryEnabled) return fail('La memoria está desactivada.')
    const items = ctx.services.memory.list(input.query).slice(0, 15)
    return ok(
      items.length ? `${items.length} recuerdos relacionados.` : 'No tengo recuerdos sobre eso.',
      items.map((m) => ({ id: m.id, content: m.content, category: m.category }))
    )
  }
})

export const forget = defineTool({
  name: 'forget_memory',
  description: 'Elimina un recuerdo por su id (obtenido con search_memory) cuando el usuario pida olvidarlo.',
  schema: z.object({ id: z.string().uuid() }).strict(),
  label: () => 'Olvidando un recuerdo',
  async execute(input, ctx) {
    const auth = await ctx.authorize({
      category: 'memory_write',
      action: 'forget',
      target: input.id,
      title: 'Eliminar recuerdo',
      description: 'Eduardo quiere eliminar un recuerdo.'
    })
    if (!auth.allowed) return deniedMessage(auth.reason)
    ctx.services.memory.remove(input.id)
    ctx.services.permissions.complete(auth.logId, true)
    return ok('Recuerdo eliminado.')
  }
})
