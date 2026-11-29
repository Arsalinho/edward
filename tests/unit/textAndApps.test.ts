import { describe, expect, it } from 'vitest'
import { matchScore, normalizeText, formatBytes } from '../../src/shared/text'
import { isLaunchableStartEntry, rankApps, resolveApp } from '../../src/main/windows/appMatching'
import type { AppEntry } from '../../src/shared/types'

const app = (name: string, extra: Partial<AppEntry> = {}): AppEntry => ({
  id: name,
  name,
  launchTarget: `${name}.id`,
  source: 'start_menu',
  status: 'authorized',
  aliases: [],
  launchCount: 0,
  ...extra
})

const APPS = [
  app('Spotify'),
  app('Discord'),
  app('Visual Studio Code'),
  app('Google Chrome'),
  app('Calculadora'),
  app('Explorador de archivos'),
  app('Blender 5.3'),
  app('Steam', { aliases: ['juegos'] }),
  app('Unity Hub', { status: 'blocked' })
]

describe('texto', () => {
  it('normaliza acentos y mayúsculas', () => {
    expect(normalizeText('  ¡Canción  ÁRBOL! ')).toBe('cancion arbol')
  })
  it('puntúa coincidencias exactas por encima de parciales', () => {
    expect(matchScore('spotify', 'Spotify')).toBe(1)
    expect(matchScore('code', 'Visual Studio Code')).toBeGreaterThan(0.85)
    expect(matchScore('spotfy', 'Spotify')).toBeGreaterThan(0.6)
    expect(matchScore('excel', 'Spotify')).toBe(0)
  })
  it('formatea tamaños', () => {
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(0)).toBe('0 B')
  })
})

describe('resolución de aplicaciones', () => {
  it('encuentra apps por nombre, alias integrado y alias de usuario', () => {
    expect(resolveApp('spotify', APPS).best?.name).toBe('Spotify')
    expect(resolveApp('vscode', APPS).best?.name).toBe('Visual Studio Code')
    expect(resolveApp('el navegador', APPS).best?.name).toBe('Google Chrome')
    expect(resolveApp('juegos', APPS).best?.name).toBe('Steam')
    expect(resolveApp('blender', APPS).best?.name).toBe('Blender 5.3')
  })
  it('tolera erratas leves', () => {
    expect(resolveApp('discrod', APPS).best?.name).toBe('Discord')
  })
  it('no inventa coincidencias', () => {
    expect(resolveApp('photoshop', APPS).best).toBeUndefined()
  })
  it('desempata a favor de la app más usada', () => {
    const list = [app('Notas A', { launchCount: 0 }), app('Notas B', { launchCount: 40 })]
    expect(rankApps('notas', list)[0].app.name).toBe('Notas B')
  })
  it('filtra desinstaladores y documentos del menú Inicio', () => {
    expect(isLaunchableStartEntry('Uninstall Foo', 'foo')).toBe(false)
    expect(isLaunchableStartEntry('Manual de Foo', 'C:/foo/manual.pdf')).toBe(false)
    expect(isLaunchableStartEntry('Sitio web', 'https://foo.com')).toBe(false)
    expect(isLaunchableStartEntry('Spotify', 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify')).toBe(true)
  })
})
