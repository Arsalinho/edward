import type { AttachmentKind } from './types'

export const ATTACHMENT_LIMITS = {
  maxFiles: 8,
  textBytes: 300 * 1024,
  binaryBytes: 5 * 1024 * 1024,
  dialogExtensions: [
    'png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'txt', 'md', 'json', 'csv', 'log', 'xml', 'yml', 'yaml', 'toml', 'ini',
    'js', 'jsx', 'ts', 'tsx', 'py', 'cs', 'cpp', 'c', 'h', 'hpp', 'java', 'kt', 'go', 'rs', 'rb', 'php', 'lua', 'gd',
    'html', 'css', 'scss', 'sql', 'sh', 'ps1', 'bat', 'vue', 'svelte', 'swift', 'dart', 'shader', 'glsl', 'hlsl'
  ]
}

const IMAGE: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp'
}

/** Clasifica un adjunto por extensión. Devuelve null si no es un tipo admitido. */
export function classifyAttachment(name: string): { kind: AttachmentKind; mimeType: string } | null {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  if (IMAGE[ext]) return { kind: 'image', mimeType: IMAGE[ext] }
  if (ext === 'pdf') return { kind: 'pdf', mimeType: 'application/pdf' }
  if (ATTACHMENT_LIMITS.dialogExtensions.includes(ext) || !name.includes('.')) return { kind: 'text', mimeType: 'text/plain' }
  return null
}
