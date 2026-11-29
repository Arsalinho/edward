import fs from 'node:fs'
import path from 'node:path'
import { shell } from 'electron'
import type { AppEntry, AppStatus } from '../../shared/types'
import type { AppRepository } from '../database/repositories'
import { UserFacingError } from '../infra/ipc'
import { createLogger } from '../infra/logger'
import { runPowerShell, runPowerShellJson } from './powershell'
import { listMacApps } from '../platform/macos'
import { isLaunchableStartEntry, resolveApp } from './appMatching'

const log = createLogger('apps')

const LIST_START_APPS = `Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress`

/** Abre una app del menú Inicio. El AppUserModelID llega por variable de entorno, nunca interpolado. */
export const LAUNCH_START_APP = `Start-Process -FilePath ('shell:AppsFolder\\' + $env:EDWARD_APPID)`

/**
 * Registro de aplicaciones. La detección usa Get-StartApps, el mismo origen que
 * el menú Inicio de Windows (incluye apps de escritorio y de Microsoft Store),
 * por lo que no se inventa ninguna ruta.
 */
export class AppRegistry {
  private scanning: Promise<AppEntry[]> | null = null
  private lastScan = 0

  constructor(
    private readonly repo: AppRepository,
    private readonly onChange: (apps: AppEntry[]) => void
  ) {}

  list(): AppEntry[] {
    return this.repo.list()
  }

  get(id: string): AppEntry {
    const app = this.repo.get(id)
    if (!app) throw new UserFacingError('Aplicación no encontrada')
    return app
  }

  /** Escanea el menú Inicio (con caché de 5 minutos salvo que se fuerce). */
  async scan(force = false): Promise<AppEntry[]> {
    if (!force && Date.now() - this.lastScan < 5 * 60_000 && this.repo.list().length) return this.repo.list()
    if (this.scanning) return this.scanning
    this.scanning = (async () => {
      try {
        // Windows: menú Inicio (Get-StartApps). macOS: paquetes .app de las carpetas de Aplicaciones.
        const detected =
          process.platform === 'darwin'
            ? (await listMacApps()).filter((a) => isLaunchableStartEntry(a.name, a.launchTarget))
            : (await runPowerShellJson<{ Name: string; AppID: string }>(LIST_START_APPS, { timeoutMs: 30_000 }))
                .filter((r) => isLaunchableStartEntry(r.Name, r.AppID))
                .map((r) => ({ name: r.Name.trim(), launchTarget: r.AppID.trim() }))
        this.repo.syncDetected(detected)
        this.lastScan = Date.now()
        log.info(`Detectadas ${detected.length} aplicaciones`)
      } catch (err) {
        log.error('No se pudieron detectar las aplicaciones', err)
        throw new UserFacingError('No se pudieron leer las aplicaciones de Windows')
      } finally {
        this.scanning = null
      }
      const apps = this.repo.list()
      this.onChange(apps)
      return apps
    })()
    return this.scanning
  }

  resolve(query: string): { best?: AppEntry; alternatives: AppEntry[] } {
    return resolveApp(query, this.repo.list())
  }

  setStatus(id: string, status: AppStatus): AppEntry {
    const app = this.repo.setStatus(id, status)
    this.onChange(this.repo.list())
    return app
  }

  setAliases(id: string, aliases: string[]): AppEntry {
    const clean = [...new Set(aliases.map((a) => a.trim()).filter(Boolean))].slice(0, 12)
    const app = this.repo.setAliases(id, clean)
    this.onChange(this.repo.list())
    return app
  }

  addManual(exePath: string, name?: string): AppEntry {
    if (!fs.existsSync(exePath)) throw new UserFacingError('El archivo no existe')
    if (!/\.(exe|lnk|bat|cmd|appref-ms|app)$/i.test(exePath)) {
      throw new UserFacingError(
        process.platform === 'darwin' ? 'Selecciona una aplicación (.app)' : 'Selecciona un ejecutable (.exe) o un acceso directo (.lnk)'
      )
    }
    const app = this.repo.addManual(name?.trim() || path.basename(exePath).replace(/\.[^.]+$/, ''), exePath)
    this.onChange(this.repo.list())
    return app
  }

  remove(id: string): void {
    const app = this.get(id)
    if (app.source === 'manual') this.repo.delete(id)
    else this.repo.setStatus(id, 'blocked')
    this.onChange(this.repo.list())
  }

  /** Lanza una app registrada. No valida permisos: eso lo hace la capa de herramientas. */
  async launch(id: string): Promise<AppEntry> {
    const app = this.get(id)
    if (app.status === 'blocked') throw new UserFacingError(`${app.name} está bloqueada en los permisos`)
    if (app.source === 'manual' || process.platform === 'darwin') {
      // macOS: launchTarget es la ruta del paquete .app (abrirlo equivale a hacer doble clic).
      const error = await shell.openPath(app.launchTarget)
      if (error) throw new UserFacingError(`No se pudo abrir ${app.name}: ${error}`)
    } else {
      // ShellExecute sobre shell:AppsFolder\<AppUserModelID>, igual que el menú Inicio. Lanzar explorer.exe
      // como proceso hijo falla en algunos equipos (se cierra con 0xC0000409 sin abrir nada).
      if (/["\r\n]/.test(app.launchTarget)) throw new UserFacingError('Identificador de aplicación inválido')
      try {
        await runPowerShell(LAUNCH_START_APP, { env: { EDWARD_APPID: app.launchTarget }, timeoutMs: 20_000 })
      } catch (err) {
        log.error(`No se pudo abrir ${app.name}`, err)
        throw new UserFacingError(`Windows no pudo abrir ${app.name}. Puede que se haya desinstalado: pulsa "Volver a detectar" en Sistema.`)
      }
    }
    this.repo.recordLaunch(app.id)
    this.onChange(this.repo.list())
    return app
  }
}
