import { useEffect } from 'react'
import { create } from 'zustand'
import type { SpotifyPlayback, SpotifyStatus } from '@shared/types'
import { api, errorMessage } from '../../lib/api'
import { notify } from '../../stores/notificationStore'

interface SpotifyState {
  status: SpotifyStatus | null
  playback: SpotifyPlayback | null
  error: string | null
  loading: boolean
  refreshStatus(): Promise<void>
  refreshPlayback(): Promise<void>
  /** Ejecuta una orden y refresca el estado. Devuelve false si falló. */
  command(fn: () => Promise<unknown>, optimistic?: Partial<SpotifyPlayback>): Promise<boolean>
}

export const useSpotify = create<SpotifyState>((set, get) => ({
  status: null,
  playback: null,
  error: null,
  loading: false,
  async refreshStatus() {
    try {
      set({ status: await api.spotify.status() })
    } catch (err) {
      set({ error: errorMessage(err) })
    }
  },
  async refreshPlayback() {
    if (!get().status?.connected) return
    try {
      set({ playback: await api.spotify.playback(), error: null })
    } catch (err) {
      set({ error: errorMessage(err) })
    }
  },
  async command(fn, optimistic) {
    const prev = get().playback
    if (optimistic && prev) set({ playback: { ...prev, ...optimistic } })
    try {
      await fn()
      window.setTimeout(() => void get().refreshPlayback(), 450)
      return true
    } catch (err) {
      if (prev) set({ playback: prev })
      notify('error', 'Spotify', errorMessage(err))
      return false
    }
  }
}))

let consumers = 0
let timer = 0

/** Mantiene sincronizado el estado de Spotify mientras haya algún componente que lo muestre. */
export function useSpotifyPolling(intervalMs = 3000): void {
  useEffect(() => {
    consumers++
    const s = useSpotify.getState()
    void s.refreshStatus().then(() => useSpotify.getState().refreshPlayback())
    const off = api.on('evt:spotify-changed', (status) => {
      useSpotify.setState({ status })
      void useSpotify.getState().refreshPlayback()
    })
    if (consumers === 1) {
      timer = window.setInterval(() => {
        if (!document.hidden) void useSpotify.getState().refreshPlayback()
      }, intervalMs)
    }
    return () => {
      off()
      consumers--
      if (consumers === 0) window.clearInterval(timer)
    }
  }, [intervalMs])
}
