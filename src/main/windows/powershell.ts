import { spawn } from 'node:child_process'

export interface PowerShellOptions {
  /** Parámetros que el script lee mediante $env:NOMBRE (nunca se interpolan en el código). */
  env?: Record<string, string>
  timeoutMs?: number
  signal?: AbortSignal
}

const PRELUDE = "$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; "

/**
 * Ejecuta un script de PowerShell **fijo** definido en el código de EDWARD.
 * Los datos variables se pasan como variables de entorno, lo que evita
 * cualquier inyección de comandos. Nunca se ejecuta texto procedente de la IA.
 */
export function runPowerShell(script: string, opts: PowerShellOptions = {}): Promise<string> {
  if (process.platform !== 'win32') {
    return Promise.reject(new Error('Esta función sólo está disponible en Windows'))
  }
  const encoded = Buffer.from(PRELUDE + script, 'utf16le').toString('base64')
  return new Promise((resolve, reject) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      {
        windowsHide: true,
        env: { ...process.env, ...(opts.env ?? {}) }
      }
    )
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('La operación de Windows tardó demasiado'))
    }, opts.timeoutMs ?? 15_000)
    const onAbort = () => {
      child.kill()
      reject(new Error('Operación cancelada'))
    }
    opts.signal?.addEventListener('abort', onAbort, { once: true })
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (d: string) => (stdout += d))
    child.stderr.on('data', (d: string) => (stderr += d))
    child.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      opts.signal?.removeEventListener('abort', onAbort)
      if (code === 0) resolve(stdout.trim())
      else reject(new Error(stderr.trim().split('\n')[0] || `PowerShell terminó con código ${code}`))
    })
  })
}

/** Ejecuta y parsea JSON; normaliza a array (ConvertTo-Json devuelve un objeto si hay un solo elemento). */
export async function runPowerShellJson<T>(script: string, opts?: PowerShellOptions): Promise<T[]> {
  const out = await runPowerShell(script, opts)
  if (!out) return []
  const parsed = JSON.parse(out) as T | T[]
  return Array.isArray(parsed) ? parsed : [parsed]
}
