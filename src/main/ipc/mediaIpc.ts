import { z } from 'zod'
import { IPC } from '../../shared/api'
import { handle, noArgs } from '../infra/ipc'
import type { IpcDeps } from './deps'

const videoId = z.string().regex(/^[A-Za-z0-9_-]{11}$/)

export function registerMediaIpc(d: IpcDeps): void {
  const sp = d.services.spotify
  const yt = d.services.youtube

  handle(IPC.spotifyStatus, noArgs, () => sp.status())
  handle(IPC.spotifyConnect, noArgs, () => sp.connect())
  handle(IPC.spotifyDisconnect, noArgs, () => sp.disconnect())
  handle(IPC.spotifyPlayback, noArgs, () => sp.playback())
  handle(IPC.spotifyPlay, noArgs, () => sp.play())
  handle(IPC.spotifyPause, noArgs, () => sp.pause())
  handle(IPC.spotifyNext, noArgs, () => sp.next())
  handle(IPC.spotifyPrevious, noArgs, () => sp.previous())
  handle(IPC.spotifyVolume, z.tuple([z.number().min(0).max(100)]), ([v]) => sp.setVolume(v))
  handle(IPC.spotifySeek, z.tuple([z.number().min(0).max(24 * 3600 * 1000)]), ([ms]) => sp.seek(ms))
  handle(IPC.spotifyDevices, noArgs, () => sp.devices())
  handle(IPC.spotifyTransfer, z.tuple([z.string().min(1).max(100)]), ([id]) => sp.transfer(id, true))
  handle(IPC.spotifyPlaySearch, z.tuple([z.string().min(1).max(200)]), ([q]) => sp.playSearch(q))

  handle(IPC.youtubeStatus, noArgs, () => yt.status())
  handle(IPC.youtubeSearch, z.tuple([z.string().min(1).max(150)]), ([q]) => yt.search(q))
  handle(IPC.youtubeDetails, z.tuple([videoId]), ([id]) => yt.details(id))
  handle(IPC.youtubeOpenBrowser, z.tuple([videoId]), ([id]) => yt.openInBrowser(id))
  handle(IPC.youtubePlayInApp, z.tuple([videoId, z.string().max(300).optional()]), ([id, title]) => yt.playInApp(id, title))
  handle(IPC.youtubeControl, z.tuple([z.enum(['play', 'pause', 'toggle', 'forward', 'rewind', 'close', 'mute', 'unmute'])]), ([a]) =>
    yt.control(a)
  )
  handle(IPC.youtubePlayerState, noArgs, () => yt.playerState())
}
