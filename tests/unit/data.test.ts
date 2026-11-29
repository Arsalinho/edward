import { beforeEach, describe, expect, it } from 'vitest'
import { AppDatabase } from '../../src/main/database/database'
import {
  ActionLogRepository,
  AppRepository,
  ConversationRepository,
  KvRepository,
  MemoryRepository,
  SecretRepository
} from '../../src/main/database/repositories'
import { SettingsService } from '../../src/main/settings/settingsService'
import { SecretStore, type Cipher } from '../../src/main/settings/secretStore'
import { MemoryService, relevance } from '../../src/main/memory/memoryService'
import { PermissionService } from '../../src/main/permissions/permissionService'
import { deepMerge, defaultSettings, normalizeSettings } from '../../src/shared/settings'
import type { PermissionRequest } from '../../src/shared/types'

let db: AppDatabase
beforeEach(async () => {
  db = await AppDatabase.open(null)
})

describe('ajustes', () => {
  it('completa valores por defecto y recupera secciones válidas de datos corruptos', () => {
    const s = normalizeSettings({ appearance: { theme: 'aurora' }, voice: { rate: 'rápido' } })
    expect(s.appearance.theme).toBe('aurora')
    expect(s.voice.rate).toBe(1)
    expect(s.permissions.close_app).toBe('ask')
  })
  it('fusiona en profundidad reemplazando arrays', () => {
    const base = defaultSettings()
    const merged = deepMerge(base, { files: { projectFolders: [{ name: 'A', path: 'C:/A' }] }, appearance: { accent: '#ffffff' } })
    expect(merged.files.projectFolders).toHaveLength(1)
    expect(merged.appearance.theme).toBe('emerald')
  })
  it('persiste y valida actualizaciones', () => {
    const kv = new KvRepository(db)
    const svc = new SettingsService(kv)
    svc.update({ assistant: { userName: 'Ana' } })
    expect(new SettingsService(kv).get().assistant.userName).toBe('Ana')
    expect(() => svc.update({ appearance: { accent: 'verde' } })).toThrow(/Ajuste inválido/)
  })
})

describe('secretos', () => {
  const fakeCipher: Cipher = {
    isAvailable: () => true,
    encrypt: (s) => Buffer.from([...Buffer.from(s)].reverse()),
    decrypt: (b) => Buffer.from([...b].reverse()).toString()
  }
  it('nunca almacena el texto plano', () => {
    const repo = new SecretRepository(db)
    const store = new SecretStore(repo, fakeCipher)
    store.set('anthropic_api_key', 'sk-ant-secreto')
    expect(repo.get('anthropic_api_key')).not.toContain('sk-ant-secreto')
    expect(store.get('anthropic_api_key')).toBe('sk-ant-secreto')
  })
  it('rechaza guardar si el cifrado no está disponible', () => {
    const store = new SecretStore(new SecretRepository(db), { ...fakeCipher, isAvailable: () => false })
    expect(() => store.set('openai_api_key', 'sk-x')).toThrow(/texto plano/)
  })
})

describe('conversaciones', () => {
  it('crea, guarda mensajes, busca y borra en cascada', () => {
    const repo = new ConversationRepository(db)
    const c = repo.create()
    repo.saveMessage({
      id: crypto.randomUUID(),
      conversationId: c.id,
      role: 'user',
      content: 'Quiero aprender Blender',
      attachments: [{ id: 'a', name: 'foto.png', mimeType: 'image/png', size: 10, kind: 'image', data: 'AAAA' }],
      tools: [],
      createdAt: Date.now(),
      status: 'complete'
    })
    const msgs = repo.messages(c.id)
    expect(msgs).toHaveLength(1)
    expect(msgs[0].attachments[0].data).toBeUndefined() // los binarios no se persisten
    expect(repo.search('blender')[0].conversationId).toBe(c.id)
    expect(repo.list('blender')).toHaveLength(1)
    repo.delete(c.id)
    expect(repo.list()).toHaveLength(0)
  })
})

describe('memoria', () => {
  it('evita duplicados y selecciona recuerdos relevantes', () => {
    const svc = new MemoryService(new MemoryRepository(db))
    svc.create('Prefiero respuestas breves', 'preference', 'user')
    svc.create('Prefiero respuestas breves', 'preference', 'assistant')
    svc.create('Mi proyecto principal es un juego de plataformas en Godot', 'project', 'user')
    svc.create('Mi gato se llama Pixel', 'fact', 'user')
    expect(svc.list()).toHaveLength(3)
    const relevant = svc.relevantFor('¿qué motor uso para mi juego?')
    expect(relevant.map((m) => m.content)).toContain('Prefiero respuestas breves')
    expect(relevant.map((m) => m.content)).toContain('Mi proyecto principal es un juego de plataformas en Godot')
    expect(relevant.map((m) => m.content)).not.toContain('Mi gato se llama Pixel')
    expect(relevance('gato', 'Mi gato se llama Pixel')).toBe(1)
  })
})

describe('registro de apps', () => {
  it('sincroniza preservando estado y elimina las desinstaladas', () => {
    const repo = new AppRepository(db)
    repo.syncDetected([
      { name: 'Spotify', launchTarget: 'spotify!app' },
      { name: 'Discord', launchTarget: 'com.discord' }
    ])
    const spotify = repo.getByTarget('spotify!app')!
    expect(spotify.status).toBe('pending')
    repo.setStatus(spotify.id, 'authorized')
    repo.addManual('Mi juego', 'C:/Juegos/juego.exe')
    repo.syncDetected([{ name: 'Spotify', launchTarget: 'spotify!app' }])
    expect(repo.getByTarget('spotify!app')!.status).toBe('authorized')
    expect(repo.getByTarget('com.discord')).toBeUndefined()
    expect(repo.getByTarget('C:/Juegos/juego.exe')).toBeDefined()
  })
})

describe('permisos', () => {
  function setup() {
    const settings = new SettingsService(new KvRepository(db))
    const requests: PermissionRequest[] = []
    const svc = new PermissionService(settings, new ActionLogRepository(db), {
      request: (r) => requests.push(r),
      resolved: () => undefined,
      log: () => undefined
    })
    return { settings, svc, requests }
  }
  const base = { action: 'test', target: 'algo', title: 't', description: 'd', origin: 'assistant' as const }

  it('permite directamente con política "allow" y registra la acción', async () => {
    const { svc } = setup()
    const r = await svc.authorize({ ...base, category: 'open_url' })
    expect(r.allowed).toBe(true)
    svc.complete(r.logId, true)
    expect(svc.list()[0].status).toBe('executed')
  })

  it('bloquea con política "deny" sin preguntar', async () => {
    const { svc, settings, requests } = setup()
    settings.update({ permissions: { open_url: 'deny' } })
    const r = await svc.authorize({ ...base, category: 'open_url' })
    expect(r).toMatchObject({ allowed: false, reason: 'policy_denied' })
    expect(requests).toHaveLength(0)
  })

  it('pide confirmación y respeta la respuesta del usuario', async () => {
    const { svc, requests } = setup()
    const pending = svc.authorize({ ...base, category: 'close_app' })
    await Promise.resolve()
    expect(requests).toHaveLength(1)
    svc.respond(requests[0].id, 'deny')
    expect((await pending).reason).toBe('user_denied')
  })

  it('"permitir siempre" cambia la política de la categoría', async () => {
    const { svc, requests, settings } = setup()
    const pending = svc.authorize({ ...base, category: 'open_file' })
    await Promise.resolve()
    svc.respond(requests[0].id, 'allow_always')
    expect((await pending).allowed).toBe(true)
    expect(settings.get().permissions.open_file).toBe('allow')
  })

  it('fuerza la confirmación de apps pendientes aunque la política sea allow', async () => {
    const { svc, requests } = setup()
    let remembered = false
    const pending = svc.authorize({ ...base, category: 'launch_app', forceConfirm: true, onRemember: () => (remembered = true) })
    await Promise.resolve()
    expect(requests).toHaveLength(1)
    svc.respond(requests[0].id, 'allow_always')
    expect((await pending).allowed).toBe(true)
    expect(remembered).toBe(true)
  })

  it('permite cancelar una operación pendiente', async () => {
    const { svc } = setup()
    const pending = svc.authorize({ ...base, category: 'close_app' })
    await Promise.resolve()
    svc.cancel(svc.list()[0].id)
    expect((await pending).reason).toBe('cancelled')
    expect(svc.list()[0].status).toBe('cancelled')
  })
})
