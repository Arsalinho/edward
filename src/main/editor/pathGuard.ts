import path from 'node:path'

/** Devuelve true si `child` está dentro de `parent` (o es el mismo directorio). Insensible a mayúsculas en Windows. */
export function isPathInside(child: string, parent: string): boolean {
  const norm = (p: string) => {
    const r = path.resolve(p)
    return process.platform === 'win32' ? r.toLowerCase() : r
  }
  const rel = path.relative(norm(parent), norm(child))
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i

/** Valida un nombre de archivo/carpeta (sin rutas ni caracteres prohibidos por Windows). */
export function validateFileName(name: string): string | null {
  const n = name.trim()
  if (!n) return 'El nombre no puede estar vacío'
  if (n.length > 200) return 'El nombre es demasiado largo'
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(n)) return 'El nombre contiene caracteres no permitidos'
  if (RESERVED.test(n)) return 'Ese nombre está reservado por Windows'
  if (/[. ]$/.test(n)) return 'El nombre no puede terminar en punto o espacio'
  if (n === '.' || n === '..') return 'Nombre inválido'
  return null
}

/** Extensiones que nunca se abren por orden de la IA (ejecutables y scripts). */
export const EXECUTABLE_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.com', '.ps1', '.psm1', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.wsh',
  '.msi', '.msp', '.scr', '.pif', '.reg', '.lnk', '.hta', '.cpl', '.jar', '.appref-ms', '.url',
  // macOS
  '.app', '.command', '.sh', '.zsh', '.pkg', '.mpkg', '.dmg', '.scpt', '.applescript', '.workflow', '.terminal', '.tool'
])

export function isExecutablePath(p: string): boolean {
  return EXECUTABLE_EXTENSIONS.has(path.extname(p).toLowerCase())
}
