import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { isWakePhrase } from '../../src/shared/wakePhrase'

/**
 * "Oye Edward": se carga el modelo local real (Vosk) dentro de la app y se le pasa audio
 * generado con la voz española de Windows (tests/fixtures/*.wav). No usa el micrófono.
 */
let app: ElectronApplication
let page: Page
let userData: string

/** Lee un WAV PCM de 16 bits (busca el bloque "data") y añade medio segundo de silencio a cada lado. */
function readWav(file: string): { samples: number[]; rate: number } {
  const b = fs.readFileSync(path.join(process.cwd(), 'tests', 'fixtures', file))
  const rate = b.readUInt32LE(24)
  let off = 12
  while (off < b.length - 8) {
    const id = b.toString('ascii', off, off + 4)
    const size = b.readUInt32LE(off + 4)
    if (id === 'data') {
      const pad = new Array(Math.round(rate * 0.5)).fill(0)
      const samples: number[] = []
      for (let i = off + 8; i + 1 < off + 8 + size; i += 2) samples.push(Math.round((b.readInt16LE(i) / 32768) * 1e4) / 1e4)
      return { samples: [...pad, ...samples, ...pad], rate }
    }
    off += 8 + size + (size % 2)
  }
  throw new Error(`WAV sin datos: ${file}`)
}

test.beforeAll(async () => {
  userData = fs.mkdtempSync(path.join(os.tmpdir(), 'edward-wake-'))
  const exe = process.env.EDWARD_EXE
  app = await electron.launch({
    ...(exe ? { executablePath: exe, args: [] } : { args: ['.'] }),
    env: { ...process.env, EDWARD_USER_DATA_DIR: userData }
  })
  page = await app.firstWindow()
  await page.waitForSelector('[data-testid="page-home"]')
})

test.afterAll(async () => {
  await app?.close()
  fs.rmSync(userData, { recursive: true, force: true })
})

const recognize = (file: string) => {
  const { samples, rate } = readWav(file)
  return page.evaluate(({ samples, rate }) => window.edward.wake.recognize(samples, rate), { samples, rate })
}

test('reconoce "Oye Eduardo" con el modelo local', async () => {
  test.setTimeout(120_000)
  const text = await recognize('oye-eduardo.wav')
  expect(isWakePhrase(text), `Vosk oyó: "${text}"`).toBe(true)
})

test('reconoce "Oye Edward" con el modelo local', async () => {
  const text = await recognize('oye-edward.wav')
  expect(isWakePhrase(text), `Vosk oyó: "${text}"`).toBe(true)
})

test('no se activa con una frase normal', async () => {
  const text = await recognize('negativo.wav')
  expect(isWakePhrase(text), `Vosk oyó: "${text}"`).toBe(false)
})

test('en vivo: al oír "Oye Eduardo" por el micrófono, Eduardo escucha la orden y la envía al chat', async () => {
  test.setTimeout(150_000)
  // Micrófono simulado de Chromium que reproduce en bucle el WAV de prueba.
  const wav = path.join(process.cwd(), 'tests', 'fixtures', 'oye-eduardo.wav')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edward-wake-live-'))
  const exe = process.env.EDWARD_EXE
  const flags = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`]
  const live = await electron.launch({
    ...(exe ? { executablePath: exe, args: flags } : { args: ['.', ...flags] }),
    env: { ...process.env, EDWARD_USER_DATA_DIR: dir }
  })
  try {
    const p = await live.firstWindow()
    await p.waitForSelector('[data-testid="page-home"]')
    await p.evaluate(() => window.edward.settings.update({ voice: { wakeWordEnabled: true, sttProvider: 'none', ttsEngine: 'off' } }))
    await expect(p.getByTestId('wake-indicator')).toBeVisible()
    // Sin proveedor de voz, la orden se transcribe en local y llega al chat como mensaje de voz.
    await expect(p.getByTestId('message-user').first()).toBeVisible({ timeout: 120_000 })
    await expect(p.getByTestId('page-chat')).toBeVisible()
  } finally {
    await live.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('el interruptor pide consentimiento y muestra el indicador', async () => {
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-voice').click()
  await page.getByRole('switch', { name: 'Oye Edward' }).click()
  await page.getByTestId('wake-consent').click()
  await expect(page.getByTestId('wake-indicator')).toBeVisible()
  // Clic en el indicador = desactivar al instante.
  await page.getByTestId('wake-indicator').click()
  await expect(page.getByTestId('wake-indicator')).toBeHidden()
  const s = await page.evaluate(() => window.edward.settings.get())
  expect(s.voice.wakeWordEnabled).toBe(false)
})
