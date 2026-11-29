/**
 * Intérprete determinista de órdenes directas en español (y algunas en inglés).
 * No es una IA: reconoce patrones claros ("abre Spotify", "pausa", "¿qué hora es?")
 * para ejecutarlos al instante y sin conexión. Todo lo demás va al modelo de IA.
 */

export interface ParsedCommand {
  tool: string
  input: Record<string, unknown>
  /** 'high': se ejecuta directamente aunque haya IA. 'low': sólo si no hay IA configurada. */
  confidence: 'high' | 'low'
}

const WEBSITES = new Set([
  'youtube', 'google', 'gmail', 'github', 'twitter', 'x', 'reddit', 'wikipedia', 'netflix', 'twitch',
  'instagram', 'facebook', 'amazon', 'chatgpt', 'claude', 'google maps', 'maps', 'drive', 'outlook'
])

const KNOWN_FOLDERS = /^(?:(?:la|mi|mis) )?(?:carpeta (?:de )?)?(escritorio|documentos|mis documentos|descargas|imagenes|imágenes|fotos|musica|música|videos|vídeos|carpeta personal)$/i

function clean(text: string): string {
  return text
    .trim()
    .replace(/^[¡¿]+/, '')
    .replace(/[.!?¡¿]+$/g, '')
    .replace(/^(?:oye |hey |ey )?(?:edward|eduardo)[,:\s]+/i, '')
    .replace(/^(?:por favor|porfa)[,\s]+/i, '')
    .replace(/[,\s]+(?:por favor|porfa)$/i, '')
    .trim()
}

function stripArticle(s: string): string {
  return s
    .replace(/^(?:la app (?:de )?|la aplicaci[oó]n (?:de )?|el programa (?:de )?|el juego (?:de )?|la |el |los |las |un |una )/i, '')
    .trim()
}

export function parseCommand(input: string): ParsedCommand | null {
  const text = clean(input)
  if (!text || text.length > 160) return null
  const lower = text.toLowerCase()

  // ── Hora y fecha
  if (/^(?:qu[eé] hora es|dime la hora|qu[eé] d[ií]a es(?: hoy)?|qu[eé] fecha es(?: hoy)?|what time is it|what'?s the date)$/i.test(lower)) {
    return { tool: 'get_datetime', input: {}, confidence: 'high' }
  }

  // ── Estado de Spotify
  if (/^(?:qu[eé] (?:canci[oó]n|tema|m[uú]sica) (?:est[aá] sonando|suena|es esta)|qu[eé] est[aá] sonando|what'?s playing)$/i.test(lower)) {
    return { tool: 'spotify_now_playing', input: {}, confidence: 'high' }
  }

  // ── Controles de reproducción
  if (/^(?:pausa|pausar|pausa (?:la m[uú]sica|spotify|la canci[oó]n)|para la m[uú]sica|det[eé]n la m[uú]sica|pause(?: music)?)$/i.test(lower)) {
    return { tool: 'spotify_control', input: { action: 'pause' }, confidence: 'high' }
  }
  if (/^(?:(?:pasa a |pon )?la )?(?:siguiente|pr[oó]xima)(?: canci[oó]n| tema)?$|^(?:pasa|salta)(?: la canci[oó]n| de canci[oó]n)?$|^(?:next|skip)(?: song)?$/i.test(lower)) {
    return { tool: 'spotify_control', input: { action: 'next' }, confidence: 'high' }
  }
  if (/^(?:(?:vuelve a |pon )?la )?(?:anterior|canci[oó]n anterior)$|^previous(?: song)?$/i.test(lower)) {
    return { tool: 'spotify_control', input: { action: 'previous' }, confidence: 'high' }
  }
  if (/^(?:pon|reproduce|reanuda|play|contin[uú]a)(?: (?:la |algo de )?m[uú]sica| spotify)?$|^(?:pon|reproduce) algo$|^play music$/i.test(lower)) {
    return { tool: 'spotify_control', input: { action: 'play' }, confidence: 'high' }
  }

  // ── Volumen del sistema
  const vol = /^(sube|baja|aumenta|reduce|turn (?:up|down))(?: (?:un poco|mucho))? (?:el )?(?:volumen|volume)(?: (?:un poco|mucho))?$/i.exec(lower)
  if (vol) {
    const up = /^(sube|aumenta|turn up)/i.test(vol[1])
    const times = /mucho/.test(lower) ? 10 : 5
    return { tool: 'system_media_key', input: { key: up ? 'volume_up' : 'volume_down', times }, confidence: 'high' }
  }
  if (/^(?:silencia(?: el (?:volumen|sonido))?|quita el sonido|mute)$/i.test(lower)) {
    return { tool: 'system_media_key', input: { key: 'mute' }, confidence: 'high' }
  }

  // ── YouTube
  const ytSearch =
    /^busca(?:r)? (?:v[ií]deos|videos|un v[ií]deo) (?:sobre|de|del|acerca de) (.+?)(?: en youtube)?$/i.exec(text) ??
    /^busca(?:r)? (.+?) en youtube$/i.exec(text) ??
    /^pon (.+?) en youtube$/i.exec(text)
  if (ytSearch) return { tool: 'youtube_search', input: { query: ytSearch[1].trim() }, confidence: 'high' }

  // ── Búsqueda web
  const web = /^busca(?:r)? (.+?) en (?:google|internet)$/i.exec(text)
  if (web) return { tool: 'web_search_in_browser', input: { query: web[1].trim() }, confidence: 'high' }

  // ── Búsqueda de archivos
  const file = /^(?:busca|encuentra|localiza)(?:r)? (?:el |los |un |mis? )?(?:archivos?|ficheros?|documentos?|carpeta)(?: (?:de|del|llamados?|que se llaman?|con el nombre))? (.+)$/i.exec(text)
  if (file) {
    const query = file[1].replace(/^(?:mi |mis |el |la )/i, '').trim()
    return { tool: 'search_files', input: { query }, confidence: 'low' }
  }

  // ── Música concreta en Spotify
  const music =
    /^(?:pon|reproduce|play)(?: (?:la canci[oó]n|el tema|el disco|el [aá]lbum|la playlist|m[uú]sica de|algo de|canciones de))? (.+?)(?: en spotify)?$/i.exec(text)
  if (music && !/v[ií]deo|youtube/i.test(music[1])) {
    return { tool: 'spotify_play_search', input: { query: music[1].trim() }, confidence: 'high' }
  }

  // ── Recordar
  const rem = /^(?:recuerda|acu[eé]rdate de|remember)(?: que)? (.+)$/i.exec(text)
  if (rem) return { tool: 'remember', input: { content: rem[1].trim(), category: 'fact' }, confidence: 'low' }

  // ── Abrir cosas
  const open = /^(?:abre|abrir|abreme|ábreme|ejecuta|lanza|inicia|arranca|open|launch|start)\s+(.+)$/i.exec(text)
  if (open) {
    const target = stripArticle(open[1].trim())
    const t = target.toLowerCase()
    if (/^(?:el )?editor(?: de (?:edward|c[oó]digo|texto))?$/i.test(t)) return { tool: 'open_editor', input: {}, confidence: 'high' }
    if (WEBSITES.has(t)) return { tool: 'open_website', input: { url: t }, confidence: 'high' }
    if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t) || /^https?:\/\//.test(t)) return { tool: 'open_website', input: { url: target }, confidence: 'high' }
    if (KNOWN_FOLDERS.test(t)) {
      return { tool: 'open_folder', input: { folder: t.replace(/^(?:la |mi |mis )?(?:carpeta (?:de )?)?/, '') }, confidence: 'high' }
    }
    const folder = /^(?:mi |mis |la )?carpeta (?:de |del )?(.+)$/i.exec(target)
    if (folder) return { tool: 'open_folder', input: { folder: folder[1].replace(/^mis? /i, '').trim() }, confidence: 'high' }
    if (/^(?:los )?ajustes de edward$|^la configuraci[oó]n de edward$/i.test(t)) {
      return { tool: 'open_edward_section', input: { section: 'settings' }, confidence: 'high' }
    }
    return { tool: 'open_app', input: { name: target }, confidence: 'high' }
  }

  return null
}
