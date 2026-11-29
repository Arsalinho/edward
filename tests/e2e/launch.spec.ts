import { execSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, expect, _electron as electron } from '@playwright/test'

/**
 * Abre de verdad una app de Windows desde EDWARD (la Calculadora) y la cierra.
 * Sólo se ejecuta con EDWARD_TEST_LAUNCH=1 para no abrir aplicaciones en cada pasada.
 */
test.skip(process.env.EDWARD_TEST_LAUNCH !== '1', 'Prueba opcional: EDWARD_TEST_LAUNCH=1')

const calcCount = () =>
  Number(execSync('powershell -NoProfile -Command "@(Get-Process -Name CalculatorApp -ErrorAction SilentlyContinue).Count"').toString().trim())

test('EDWARD abre una aplicación autorizada del menú Inicio', async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'edward-launch-'))
  const exe = process.env.EDWARD_EXE
  const app = await electron.launch({
    ...(exe ? { executablePath: exe, args: [] } : { args: ['.'] }),
    env: { ...process.env, EDWARD_USER_DATA_DIR: userData }
  })
  try {
    const page = await app.firstWindow()
    await page.waitForSelector('[data-testid="page-home"]')
    const apps = await page.evaluate(() => window.edward.system.apps.list())
    const calc = apps.find((a) => a.launchTarget === 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App')
    expect(calc, 'La Calculadora debería estar detectada').toBeTruthy()
    const before = calcCount()
    await page.evaluate((id) => window.edward.system.apps.setStatus(id, 'authorized'), calc!.id)
    await page.evaluate((id) => window.edward.system.apps.launch(id), calc!.id)
    await expect.poll(calcCount, { timeout: 10_000 }).toBeGreaterThan(before)
  } finally {
    execSync('powershell -NoProfile -Command "Get-Process -Name CalculatorApp -ErrorAction SilentlyContinue | Stop-Process -Force"')
    await app.close()
    fs.rmSync(userData, { recursive: true, force: true })
  }
})
