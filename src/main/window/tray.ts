import { Menu, Tray, nativeImage } from 'electron'

export interface TrayActions {
  show(): void
  openSection(section: 'chat' | 'spotify' | 'settings'): void
  quit(): void
}

/** Icono opcional en la bandeja del sistema. */
export class AppTray {
  private tray: Tray | null = null

  constructor(
    private readonly iconPath: string,
    private readonly actions: TrayActions
  ) {}

  enable(): void {
    if (this.tray) return
    const image = nativeImage.createFromPath(this.iconPath).resize({ width: 16, height: 16 })
    this.tray = new Tray(image)
    this.tray.setToolTip('EDWARD — Eduardo está listo')
    this.tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Mostrar EDWARD', click: () => this.actions.show() },
        { type: 'separator' },
        { label: 'Hablar con Eduardo', click: () => this.actions.openSection('chat') },
        { label: 'Música', click: () => this.actions.openSection('spotify') },
        { label: 'Ajustes', click: () => this.actions.openSection('settings') },
        { type: 'separator' },
        { label: 'Salir de EDWARD', click: () => this.actions.quit() }
      ])
    )
    this.tray.on('double-click', () => this.actions.show())
    this.tray.on('click', () => this.actions.show())
  }

  disable(): void {
    this.tray?.destroy()
    this.tray = null
  }

  get enabled(): boolean {
    return this.tray !== null
  }
}
