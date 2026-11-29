import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'

/**
 * Pruebas de integración de extremo a extremo sobre la app compilada (out/).
 * Usan un directorio de datos temporal para no tocar la configuración real.
 */
let app: ElectronApplication
let page: Page
let userData: string
let notesDir: string
const errors: string[] = []
const shots = process.env.EDWARD_SCREENSHOTS

async function shot(name: string) {
  if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) })
}

test.beforeAll(async () => {
  userData = fs.mkdtempSync(path.join(os.tmpdir(), 'edward-e2e-'))
  notesDir = path.join(userData, 'Notas')
  // EDWARD_EXE permite probar la aplicación ya empaquetada (release/win-unpacked/EDWARD.exe).
  const exe = process.env.EDWARD_EXE
  app = await electron.launch({
    ...(exe ? { executablePath: exe, args: [] } : { args: ['.'] }),
    cwd: process.cwd(),
    env: { ...process.env, EDWARD_USER_DATA_DIR: userData, EDWARD_NOTES_DIR: notesDir, NODE_ENV: 'production' }
  })
  page = await app.firstWindow()
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => undefined)
  await page.waitForSelector('[data-testid="page-home"]')
})

test.afterAll(async () => {
  await app?.close()
  fs.rmSync(userData, { recursive: true, force: true })
})

test('arranca con la ventana principal, el avatar 3D y la barra de estado', async () => {
  expect(await page.title()).toBe('EDWARD')
  await expect(page.getByTestId('assistant-status')).toContainText('Listo')
  await expect(page.getByTestId('eduardo-avatar').locator('canvas')).toBeVisible()
  // Se usa el modelo hecho en Blender (no la reserva procedural).
  await expect(page.getByTestId('eduardo-avatar')).toHaveAttribute('data-avatar-source', 'blender')
  await page.waitForTimeout(1500)
  await shot('01-home')
})

test('el avatar refleja el estado real del asistente', async () => {
  for (const activity of ['listening', 'thinking', 'speaking', 'idle'] as const) {
    await page.evaluate((a) => window.edward.assistant.setActivity(a), activity)
    await expect(page.getByTestId('assistant-status')).toContainText(
      { listening: 'Escuchando', thinking: 'Pensando', speaking: 'Hablando', idle: 'Listo' }[activity]
    )
    await page.waitForTimeout(900)
    await shot(`01-avatar-${activity}`)
  }
})

test('navega por todas las secciones', async () => {
  for (const id of ['chat', 'editor', 'system', 'spotify', 'youtube', 'camera', 'memory', 'settings', 'home']) {
    await page.getByTestId(`nav-${id}`).click()
    await expect(page.getByTestId(`page-${id}`)).toBeVisible()
    await page.waitForFunction(() => !document.body.innerText.includes('Cargando…'))
    await page.waitForTimeout(id === 'editor' ? 1200 : 700)
    await shot(`02-${id}`)
  }
})

test('responde a una orden directa sin IA configurada', async () => {
  await page.getByTestId('nav-chat').click()
  await page.getByTestId('chat-new').click()
  await page.getByTestId('chat-input').fill('¿qué hora es?')
  await page.getByTestId('chat-send').click()
  const reply = page.getByTestId('message-assistant').last()
  await expect(reply).toContainText(/Son las \d{1,2}:\d{2}/)
  await expect(page.getByTestId('conversation-item').first()).toBeVisible()
  await shot('03-chat-command')
})

test('explica cómo configurar la IA cuando no hay proveedor', async () => {
  await page.getByTestId('chat-input').fill('Cuéntame un chiste')
  await page.getByTestId('chat-send').click()
  await expect(page.getByTestId('message-assistant').last()).toContainText('Inteligencia artificial')
})

test('persiste los ajustes', async () => {
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-appearance').click()
  await page.getByRole('button', { name: 'Grafito' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'graphite')
  const saved = await page.evaluate(() => window.edward.settings.get())
  expect(saved.appearance.theme).toBe('graphite')
  await page.getByRole('button', { name: 'Esmeralda' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'emerald')
})

test('guarda y elimina recuerdos en SQLite', async () => {
  await page.getByTestId('nav-memory').click()
  await page.getByTestId('memory-draft').fill('Mi lenguaje favorito es TypeScript')
  await page.getByTestId('memory-add').click()
  await expect(page.getByTestId('memory-item').first()).toContainText('TypeScript')
  const list = await page.evaluate(() => window.edward.memory.list('typescript'))
  expect(list.length).toBe(1)
  await page.evaluate((id) => window.edward.memory.remove(id), list[0].id)
  expect((await page.evaluate(() => window.edward.memory.list())).length).toBe(0)
})

test('el editor crea, guarda y lee una nota dentro del espacio de trabajo', async () => {
  const entry = await page.evaluate((dir) => window.edward.editor.createFile(dir, 'prueba.md', '# Hola'), notesDir)
  await page.evaluate((p) => window.edward.editor.writeFile(p, '# Hola Eduardo'), entry.path)
  const file = await page.evaluate((p) => window.edward.editor.readFile(p), entry.path)
  expect(file.content).toBe('# Hola Eduardo')
  // Fuera del espacio de trabajo se rechaza.
  await expect(page.evaluate(() => window.edward.editor.readFile('C:\\Windows\\win.ini'))).rejects.toThrow(/fuera de tus carpetas/)
  await page.getByTestId('nav-editor').click()
  await page.getByText('prueba.md').first().click()
  await expect(page.getByTestId('editor-tabs')).toContainText('prueba.md')
  await page.waitForTimeout(800)
  await shot('04-editor-file')
})

test('detecta aplicaciones instaladas de Windows', async () => {
  const apps = await page.evaluate(() => window.edward.system.apps.list())
  expect(apps.length).toBeGreaterThan(5)
  expect(apps.every((a) => a.launchTarget && a.name)).toBe(true)
})

test('consulta la información del sistema', async () => {
  const info = await page.evaluate(() => window.edward.system.info())
  expect(info.cpuCores).toBeGreaterThan(0)
  expect(info.totalMemory).toBeGreaterThan(0)
})

test('las claves nunca se devuelven al renderer', async () => {
  await page.evaluate(() => window.edward.secrets.set('youtube_api_key', 'AIza-prueba-e2e'))
  const status = await page.evaluate(() => window.edward.secrets.status())
  expect(status.keys.youtube_api_key).toBe(true)
  expect(JSON.stringify(status)).not.toContain('AIza-prueba-e2e')
  await page.evaluate(() => window.edward.secrets.clear('youtube_api_key'))
})

test('la configuración rápida activa chat y voz con una sola clave', async () => {
  await page.getByTestId('nav-home').click()
  await expect(page.getByTestId('quick-setup')).toBeVisible()
  const changes = await page.evaluate(() => window.edward.secrets.set('groq_api_key', 'gsk_valor_de_prueba_e2e'))
  expect(changes.length).toBe(2)
  const s = await page.evaluate(() => window.edward.settings.get())
  expect(s.ai.provider).toBe('groq')
  expect(s.voice.sttProvider).toBe('groq')
  await page.evaluate(async () => {
    await window.edward.secrets.clear('groq_api_key')
    await window.edward.settings.update({ ai: { provider: 'none' }, voice: { sttProvider: 'none' } })
  })
})

test('el renderer no tiene acceso a Node', async () => {
  const hasNode = await page.evaluate(() => typeof (globalThis as unknown as { require?: unknown }).require !== 'undefined' || typeof (globalThis as unknown as { process?: unknown }).process !== 'undefined')
  expect(hasNode).toBe(false)
})

test('la paleta de comandos se abre con Ctrl+K incluso con el foco en el editor', async () => {
  await page.getByTestId('nav-editor').click()
  await page.locator('.monaco-editor textarea').first().focus()
  await page.keyboard.press('Control+k')
  await expect(page.getByTestId('command-palette')).toBeVisible()
  await page.keyboard.type('ajustes')
  // Lo escrito va al buscador de la paleta, no al archivo abierto en el editor.
  await expect(page.getByTestId('command-palette').locator('input')).toHaveValue('ajustes')
  await shot('05-palette')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('command-palette')).toBeHidden()
})

test('sin errores de JavaScript en la interfaz', async () => {
  const relevant = errors.filter((e) => !/Autofill|DevTools|favicon/.test(e))
  expect(relevant, relevant.join('\n')).toEqual([])
})
