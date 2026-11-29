import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { runPowerShell, runPowerShellJson } from '../../src/main/windows/powershell'
import { searchFiles } from '../../src/main/windows/fileSearch'
import { listWindows, MEDIA_KEY_CODES } from '../../src/main/windows/windowManager'
import { getSystemInfo } from '../../src/main/windows/systemInfo'
import { LAUNCH_START_APP } from '../../src/main/windows/appRegistry'

// Pruebas contra Windows real (PowerShell, índice de búsqueda). No envían teclas ni abren apps.
const win = process.platform === 'win32'

describe.runIf(win)('integración con Windows', () => {
  it('pasa los parámetros por variables de entorno sin interpretarlos', async () => {
    const evil = '"; Remove-Item C:\\nada; "$(whoami)'
    const out = await runPowerShell('Write-Output $env:EDWARD_X', { env: { EDWARD_X: evil } })
    expect(out).toBe(evil)
  })

  it('lee las apps del menú Inicio con Get-StartApps', async () => {
    const apps = await runPowerShellJson<{ Name: string; AppID: string }>('Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress', {
      timeoutMs: 30_000
    })
    expect(apps.length).toBeGreaterThan(5)
    expect(apps[0]).toHaveProperty('AppID')
  }, 40_000)

  it('encuentra archivos por nombre en carpetas de proyectos', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'edward-search-'))
    fs.mkdirSync(path.join(root, 'juegos', 'plataformas'), { recursive: true })
    const target = path.join(root, 'juegos', 'plataformas', 'MiJuegoGenial.godot')
    fs.writeFileSync(target, '')
    const hits = await searchFiles('juegogenial', { extraRoots: [root] })
    expect(hits.map((h) => h.path)).toContain(target)
    fs.rmSync(root, { recursive: true, force: true })
  }, 30_000)

  it('lista ventanas abiertas', async () => {
    const wins = await listWindows()
    expect(Array.isArray(wins)).toBe(true)
    for (const w of wins) expect(Number.isInteger(w.pid)).toBe(true)
  }, 20_000)

  it('obtiene información del sistema', async () => {
    const info = await getSystemInfo()
    expect(info.disks.length).toBeGreaterThan(0)
    expect(info.cpuLoadPercent).toBeGreaterThanOrEqual(0)
  }, 20_000)

  // Abre y cierra la Calculadora de verdad. Sólo con EDWARD_TEST_LAUNCH=1 para no abrir apps en cada ejecución.
  it.runIf(process.env.EDWARD_TEST_LAUNCH === '1')('abre una app del menú Inicio por su AppUserModelID', async () => {
    const count = async () =>
      Number(await runPowerShell('@(Get-Process -Name CalculatorApp -ErrorAction SilentlyContinue).Count'))
    const before = await count()
    await runPowerShell(LAUNCH_START_APP, { env: { EDWARD_APPID: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' } })
    let after = before
    for (let i = 0; i < 20 && after <= before; i++) {
      await new Promise((r) => setTimeout(r, 300))
      after = await count()
    }
    await runPowerShell('Get-Process -Name CalculatorApp -ErrorAction SilentlyContinue | Stop-Process -Force')
    expect(after).toBeGreaterThan(before)
  }, 30_000)

  it('usa códigos de tecla multimedia estándar de Windows', () => {
    expect(MEDIA_KEY_CODES.play_pause).toBe(0xb3)
    expect(MEDIA_KEY_CODES.next).toBe(0xb0)
  })
})
