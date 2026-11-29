import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isExecutablePath, isPathInside, validateFileName } from '../../src/main/editor/pathGuard'
import { normalizeUrl } from '../../src/main/tools/definitions/webTools'
import { sanitizeSearchTerm } from '../../src/main/windows/fileSearch'
import { assertVideoId, formatIsoDuration } from '../../src/main/media/youtube/youtubeService'
import { createCodeChallenge, createCodeVerifier } from '../../src/main/media/spotify/pkce'

describe('protección de rutas', () => {
  const root = path.resolve('C:/Users/test/Proyectos')
  it('acepta rutas dentro del espacio de trabajo', () => {
    expect(isPathInside(path.join(root, 'juego', 'main.gd'), root)).toBe(true)
    expect(isPathInside(root, root)).toBe(true)
  })
  it('rechaza escapes con .. y rutas hermanas', () => {
    expect(isPathInside(path.join(root, '..', 'Secreto', 'a.txt'), root)).toBe(false)
    expect(isPathInside(path.resolve('C:/Users/test/Proyectos-otros/a.txt'), root)).toBe(false)
    expect(isPathInside(path.resolve('C:/Windows/System32'), root)).toBe(false)
  })
  it('valida nombres de archivo de Windows', () => {
    expect(validateFileName('nota.md')).toBeNull()
    expect(validateFileName('../x')).not.toBeNull()
    expect(validateFileName('a:b')).not.toBeNull()
    expect(validateFileName('CON')).not.toBeNull()
    expect(validateFileName('nombre.')).not.toBeNull()
    expect(validateFileName('   ')).not.toBeNull()
  })
  it('detecta ejecutables y scripts', () => {
    expect(isExecutablePath('C:/a/b.exe')).toBe(true)
    expect(isExecutablePath('C:/a/b.PS1')).toBe(true)
    expect(isExecutablePath('C:/a/b.docx')).toBe(false)
  })
})

describe('URLs', () => {
  it('normaliza dominios y sitios conocidos', () => {
    expect(normalizeUrl('youtube')).toBe('https://www.youtube.com/')
    expect(normalizeUrl('example.com/path')).toBe('https://example.com/path')
  })
  it('rechaza esquemas peligrosos y credenciales', () => {
    expect(normalizeUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeUrl('file:///C:/Windows/win.ini')).toBeNull()
    expect(normalizeUrl('https://user:pass@evil.com')).toBeNull()
    expect(normalizeUrl('ms-settings:privacy')).toBeNull()
    expect(normalizeUrl('hola que tal')).toBeNull()
  })
})

describe('búsqueda de archivos', () => {
  it('elimina caracteres que podrían alterar la consulta del índice', () => {
    expect(sanitizeSearchTerm("juego'; DROP--%")).toBe('juego DROP--')
    expect(sanitizeSearchTerm('mi_juego.v2')).toBe('mi_juego.v2')
  })
})

describe('YouTube', () => {
  it('valida identificadores de vídeo', () => {
    expect(assertVideoId('dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
    expect(() => assertVideoId('../../etc')).toThrow()
  })
  it('formatea duraciones ISO 8601', () => {
    expect(formatIsoDuration('PT1H2M3S')).toBe('1:02:03')
    expect(formatIsoDuration('PT4M5S')).toBe('4:05')
    expect(formatIsoDuration('PT45S')).toBe('0:45')
  })
})

describe('PKCE de Spotify', () => {
  it('genera verificador y challenge S256 válidos', () => {
    const v = createCodeVerifier()
    expect(v.length).toBeGreaterThanOrEqual(43)
    expect(v).toMatch(/^[A-Za-z0-9_-]+$/)
    // Vector de prueba del RFC 7636.
    expect(createCodeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })
})
