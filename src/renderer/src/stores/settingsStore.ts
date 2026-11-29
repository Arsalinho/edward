import { create } from 'zustand'
import { defaultSettings, type DeepPartial, type Settings } from '@shared/settings'
import { api, errorMessage } from '../lib/api'
import { notify } from './notificationStore'

interface SettingsState {
  settings: Settings
  loaded: boolean
  load(): Promise<void>
  update(patch: DeepPartial<Settings>): Promise<void>
  replace(s: Settings): void
}

export const useSettings = create<SettingsState>((set) => ({
  settings: defaultSettings(),
  loaded: false,
  async load() {
    try {
      set({ settings: await api.settings.get(), loaded: true })
    } catch (err) {
      notify('error', 'No se pudieron cargar los ajustes', errorMessage(err))
      set({ loaded: true })
    }
  },
  async update(patch) {
    try {
      set({ settings: await api.settings.update(patch) })
    } catch (err) {
      notify('error', 'No se pudo guardar el ajuste', errorMessage(err))
    }
  },
  replace: (settings) => set({ settings })
}))
