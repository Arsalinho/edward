import { describe, expect, it } from 'vitest'
import { parseCommand } from '../../src/main/core/commandRouter'

describe('parseCommand', () => {
  const cases: [string, string, Record<string, unknown>][] = [
    ['Edward, abre Spotify', 'open_app', { name: 'Spotify' }],
    ['abre Discord', 'open_app', { name: 'Discord' }],
    ['Eduardo, abre la aplicación de Steam', 'open_app', { name: 'Steam' }],
    ['abre YouTube', 'open_website', { url: 'youtube' }],
    ['abre github.com/anthropics', 'open_website', { url: 'github.com/anthropics' }],
    ['Edward, abre mi carpeta de proyectos', 'open_folder', { folder: 'proyectos' }],
    ['abre mis descargas', 'open_folder', { folder: 'descargas' }],
    ['abre el editor', 'open_editor', {}],
    ['¿Qué hora es?', 'get_datetime', {}],
    ['pon música', 'spotify_control', { action: 'play' }],
    ['Pausa Spotify', 'spotify_control', { action: 'pause' }],
    ['pasa a la siguiente canción', 'spotify_control', { action: 'next' }],
    ['canción anterior', 'spotify_control', { action: 'previous' }],
    ['¿Qué canción está sonando?', 'spotify_now_playing', {}],
    ['pon música de Queen', 'spotify_play_search', { query: 'Queen' }],
    ['busca vídeos sobre Blender', 'youtube_search', { query: 'Blender' }],
    ['busca tutoriales de Godot en youtube', 'youtube_search', { query: 'tutoriales de Godot' }],
    ['sube el volumen', 'system_media_key', { key: 'volume_up', times: 5 }],
    ['busca recetas de pasta en google', 'web_search_in_browser', { query: 'recetas de pasta' }]
  ]

  it.each(cases)('"%s" → %s', (text, tool, input) => {
    const parsed = parseCommand(text)
    expect(parsed?.tool).toBe(tool)
    expect(parsed?.input).toEqual(input)
  })

  it('reconoce la búsqueda de archivos con baja confianza (la decide la IA si existe)', () => {
    const parsed = parseCommand('Edward, busca el archivo de mi juego')
    expect(parsed).toEqual({ tool: 'search_files', input: { query: 'juego' }, confidence: 'low' })
  })

  it('no convierte "pon este vídeo" en una búsqueda de Spotify', () => {
    expect(parseCommand('pon este vídeo')?.tool).not.toBe('spotify_play_search')
  })

  it('ignora conversación normal', () => {
    expect(parseCommand('¿me explicas cómo funcionan los agujeros negros?')).toBeNull()
    expect(parseCommand('hola, ¿qué tal estás?')).toBeNull()
    expect(parseCommand('')).toBeNull()
  })
})
