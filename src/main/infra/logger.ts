import fs from 'node:fs'
import path from 'node:path'

type Level = 'debug' | 'info' | 'warn' | 'error'

let logFile: string | null = null
const MAX_SIZE = 5 * 1024 * 1024

export function initLogger(dir: string): void {
  fs.mkdirSync(dir, { recursive: true })
  logFile = path.join(dir, 'edward.log')
  try {
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > MAX_SIZE) {
      fs.renameSync(logFile, path.join(dir, 'edward.old.log'))
    }
  } catch {
    /* la rotación es best-effort */
  }
}

function serialize(arg: unknown): string {
  if (arg instanceof Error) return `${arg.name}: ${arg.message}\n${arg.stack ?? ''}`
  if (typeof arg === 'string') return arg
  try {
    return JSON.stringify(arg)
  } catch {
    return String(arg)
  }
}

function write(level: Level, scope: string, args: unknown[]): void {
  const line = `${new Date().toISOString()} [${level.toUpperCase()}] [${scope}] ${args.map(serialize).join(' ')}`
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else if (process.env.NODE_ENV !== 'production') console.log(line)
  if (logFile) {
    fs.appendFile(logFile, line + '\n', () => undefined)
  }
}

export interface Logger {
  debug(...args: unknown[]): void
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
}

export function createLogger(scope: string): Logger {
  return {
    debug: (...a) => write('debug', scope, a),
    info: (...a) => write('info', scope, a),
    warn: (...a) => write('warn', scope, a),
    error: (...a) => write('error', scope, a)
  }
}
