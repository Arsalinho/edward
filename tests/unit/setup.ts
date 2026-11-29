import os from 'node:os'
import { vi } from 'vitest'

// Los módulos del proceso principal importan 'electron'; en las pruebas se sustituye por un doble mínimo.
vi.mock('electron', () => ({
  app: { getPath: (name: string) => (name === 'home' ? os.homedir() : os.tmpdir()), getAppPath: () => process.cwd() },
  shell: { openPath: vi.fn(async () => ''), openExternal: vi.fn(async () => undefined), showItemInFolder: vi.fn(), trashItem: vi.fn(async () => undefined) },
  dialog: {},
  BrowserWindow: class {
    static getAllWindows() {
      return []
    }
  },
  ipcMain: { handle: vi.fn() }
}))
