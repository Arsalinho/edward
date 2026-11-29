import type { MediaKey, OpenWindowInfo } from '../../shared/types'
import { UserFacingError } from '../infra/ipc'
import { runPowerShell, runPowerShellJson } from './powershell'
import { focusMacWindow, hideMacWindow, listMacWindows, quitMacApp, sendMacMediaKey } from '../platform/macos'

const LIST_WINDOWS = `
Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } |
  Select-Object @{n='pid';e={$_.Id}}, @{n='processName';e={$_.ProcessName}}, @{n='title';e={$_.MainWindowTitle}} |
  ConvertTo-Json -Compress
`

const USER32 = `
Add-Type -Namespace EdwardNative -Name User32 -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr hWnd);
[DllImport("user32.dll")] public static extern bool ShowWindowAsync(System.IntPtr hWnd, int nCmdShow);
[DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr hWnd);
[DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, System.UIntPtr dwExtraInfo);
'@
`

const FOCUS = `${USER32}
$p = Get-Process -Id ([int]$env:EDWARD_PID)
$h = $p.MainWindowHandle
if ($h -eq 0) { throw 'La ventana no está disponible' }
if ([EdwardNative.User32]::IsIconic($h)) { [void][EdwardNative.User32]::ShowWindowAsync($h, 9) }
[void][EdwardNative.User32]::SetForegroundWindow($h)
`

const MINIMIZE = `${USER32}
$p = Get-Process -Id ([int]$env:EDWARD_PID)
[void][EdwardNative.User32]::ShowWindowAsync($p.MainWindowHandle, 6)
`

const CLOSE = `
$p = Get-Process -Id ([int]$env:EDWARD_PID)
if (-not $p.CloseMainWindow()) { throw 'La aplicación no aceptó la petición de cierre' }
`

/** Códigos de tecla virtual fijos para las teclas multimedia. */
export const MEDIA_KEY_CODES: Record<MediaKey, number> = {
  play_pause: 0xb3,
  next: 0xb0,
  previous: 0xb1,
  stop: 0xb2,
  volume_up: 0xaf,
  volume_down: 0xae,
  mute: 0xad
}

const SEND_KEY = `${USER32}
$vk = [byte]([int]$env:EDWARD_VK)
$times = [int]$env:EDWARD_TIMES
for ($i = 0; $i -lt $times; $i++) {
  [EdwardNative.User32]::keybd_event($vk, 0, 1, [System.UIntPtr]::Zero)
  [EdwardNative.User32]::keybd_event($vk, 0, 3, [System.UIntPtr]::Zero)
  Start-Sleep -Milliseconds 30
}
`

const isMac = process.platform === 'darwin'

export async function listWindows(): Promise<OpenWindowInfo[]> {
  if (isMac) return listMacWindows()
  const rows = await runPowerShellJson<OpenWindowInfo>(LIST_WINDOWS)
  return rows.filter((w) => w.pid !== process.pid && w.title.trim().length > 0)
}

async function assertListed(pid: number): Promise<OpenWindowInfo> {
  if (!Number.isInteger(pid) || pid <= 0) throw new UserFacingError('Identificador de proceso inválido')
  const win = (await listWindows()).find((w) => w.pid === pid)
  if (!win) throw new UserFacingError('Esa ventana ya no está abierta')
  return win
}

export async function focusWindow(pid: number): Promise<OpenWindowInfo> {
  const win = await assertListed(pid)
  if (isMac) await focusMacWindow(pid)
  else await runPowerShell(FOCUS, { env: { EDWARD_PID: String(pid) } })
  return win
}

export async function minimizeWindow(pid: number): Promise<OpenWindowInfo> {
  const win = await assertListed(pid)
  // macOS: "ocultar" la aplicación (equivalente práctico a minimizar sin permisos de Accesibilidad).
  if (isMac) await hideMacWindow(pid)
  else await runPowerShell(MINIMIZE, { env: { EDWARD_PID: String(pid) } })
  return win
}

/** Cierre amable (equivale a pulsar la X): la app puede pedir guardar cambios. */
export async function closeWindow(pid: number): Promise<OpenWindowInfo> {
  const win = await assertListed(pid)
  // macOS: se pide a la app que salga (puede preguntar si guardar cambios).
  if (isMac) await quitMacApp(pid)
  else await runPowerShell(CLOSE, { env: { EDWARD_PID: String(pid) } })
  return win
}

/** Envía una tecla multimedia del sistema (funciona con Spotify, navegadores y otros reproductores). */
export async function sendMediaKey(key: MediaKey, times = 1): Promise<void> {
  const vk = MEDIA_KEY_CODES[key]
  if (vk === undefined) throw new UserFacingError('Tecla multimedia no soportada')
  if (isMac) {
    try {
      await sendMacMediaKey(key, times)
    } catch (err) {
      throw new UserFacingError(err instanceof Error ? err.message : String(err))
    }
    return
  }
  await runPowerShell(SEND_KEY, {
    env: { EDWARD_VK: String(vk), EDWARD_TIMES: String(Math.max(1, Math.min(times, 20))) }
  })
}
