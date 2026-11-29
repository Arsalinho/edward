import * as monaco from 'monaco-editor'
import { loader } from '@monaco-editor/react'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import JsonWorker from 'monaco-editor/language/json/json.worker?worker'
import CssWorker from 'monaco-editor/language/css/css.worker?worker'
import HtmlWorker from 'monaco-editor/language/html/html.worker?worker'
import TsWorker from 'monaco-editor/language/typescript/ts.worker?worker'

/**
 * Monaco se carga desde el propio paquete (sin CDN), con sus web workers
 * empaquetados por Vite, para funcionar sin conexión.
 */
self.MonacoEnvironment = {
  getWorker(_id: string, label: string) {
    if (label === 'json') return new JsonWorker()
    if (label === 'css' || label === 'scss' || label === 'less') return new CssWorker()
    if (label === 'html' || label === 'handlebars' || label === 'razor') return new HtmlWorker()
    if (label === 'typescript' || label === 'javascript') return new TsWorker()
    return new EditorWorker()
  }
}

loader.config({ monaco })

monaco.editor.defineTheme('edward-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '5f8a76', fontStyle: 'italic' },
    { token: 'keyword', foreground: '4ef0a8' },
    { token: 'string', foreground: 'f3c886' },
    { token: 'number', foreground: '9ad7ff' },
    { token: 'type', foreground: '7fe3ff' },
    { token: 'function', foreground: 'c9a6ff' }
  ],
  colors: {
    'editor.background': '#00000000',
    'editor.foreground': '#dff7ec',
    'editorLineNumber.foreground': '#3f5f51',
    'editorLineNumber.activeForeground': '#10d98a',
    'editorCursor.foreground': '#10d98a',
    'editor.selectionBackground': '#10d98a33',
    'editor.lineHighlightBackground': '#10d98a0d',
    'editorIndentGuide.background1': '#1a2a23',
    'editorWidget.background': '#0b1310',
    'editorWidget.border': '#1d3229',
    'editorSuggestWidget.background': '#0b1310',
    'editorSuggestWidget.selectedBackground': '#10d98a26',
    'scrollbarSlider.background': '#78ffc81a',
    'scrollbarSlider.hoverBackground': '#10d98a55',
    'minimap.background': '#00000000'
  }
})

export { monaco }

const EXT_LANG: Record<string, string> = {
  ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  json: 'json', md: 'markdown', markdown: 'markdown', css: 'css', scss: 'scss', less: 'less', html: 'html', htm: 'html',
  py: 'python', cs: 'csharp', cpp: 'cpp', cc: 'cpp', c: 'c', h: 'cpp', hpp: 'cpp', java: 'java', kt: 'kotlin', go: 'go',
  rs: 'rust', rb: 'ruby', php: 'php', lua: 'lua', sql: 'sql', sh: 'shell', bash: 'shell', ps1: 'powershell',
  yml: 'yaml', yaml: 'yaml', xml: 'xml', svg: 'xml', ini: 'ini', toml: 'ini', bat: 'bat', cmd: 'bat', swift: 'swift',
  dart: 'dart', vue: 'html', svelte: 'html', gd: 'python', glsl: 'cpp', hlsl: 'cpp', shader: 'cpp', txt: 'plaintext', log: 'plaintext'
}

export function languageFor(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  return EXT_LANG[ext] ?? 'plaintext'
}

export const LANGUAGE_LABELS: Record<string, string> = {
  typescript: 'TypeScript', javascript: 'JavaScript', json: 'JSON', markdown: 'Markdown', css: 'CSS', scss: 'SCSS',
  html: 'HTML', python: 'Python', csharp: 'C#', cpp: 'C++', c: 'C', java: 'Java', kotlin: 'Kotlin', go: 'Go', rust: 'Rust',
  ruby: 'Ruby', php: 'PHP', lua: 'Lua', sql: 'SQL', shell: 'Shell', powershell: 'PowerShell', yaml: 'YAML', xml: 'XML',
  ini: 'INI', bat: 'Batch', swift: 'Swift', dart: 'Dart', plaintext: 'Texto', less: 'Less'
}
