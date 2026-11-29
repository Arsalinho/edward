import { z } from 'zod'
import { IPC } from '../../shared/api'
import { handle, noArgs } from '../infra/ipc'
import type { IpcDeps } from './deps'

const p = z.string().min(1).max(1000)
const name = z.string().min(1).max(200)

export function registerEditorIpc(d: IpcDeps): void {
  const ed = d.services.editor
  handle(IPC.editorWorkspaces, noArgs, () => ed.workspaces())
  handle(IPC.editorAddWorkspace, noArgs, () => ed.addWorkspace())
  handle(IPC.editorRemoveWorkspace, z.tuple([p]), ([dir]) => ed.removeWorkspace(dir))
  handle(IPC.editorReadDir, z.tuple([p]), ([dir]) => ed.readDir(dir))
  handle(IPC.editorReadFile, z.tuple([p]), ([file]) => ed.readFile(file))
  handle(IPC.editorWriteFile, z.tuple([p, z.string().max(20 * 1024 * 1024)]), ([file, content]) => ed.writeFile(file, content))
  handle(IPC.editorCreateFile, z.tuple([p, name, z.string().max(5 * 1024 * 1024).optional()]), ([dir, n, c]) => ed.createFile(dir, n, c))
  handle(IPC.editorCreateFolder, z.tuple([p, name]), ([dir, n]) => ed.createFolder(dir, n))
  handle(IPC.editorRename, z.tuple([p, name]), ([target, n]) => ed.rename(target, n))
  handle(IPC.editorTrash, z.tuple([p]), ([target]) => ed.trash(target))
  handle(IPC.editorOpenDialog, noArgs, () => ed.openDialog())
  handle(IPC.editorSaveAsDialog, z.tuple([z.string().max(20 * 1024 * 1024), z.string().max(200)]), ([content, suggested]) =>
    ed.saveAsDialog(content, suggested)
  )
  handle(IPC.editorSearch, z.tuple([z.string().min(1).max(200), p]), ([q, root]) => ed.search(q, root))
  handle(IPC.editorReveal, z.tuple([p]), ([target]) => ed.reveal(target))
}
