import { create } from 'zustand'
import type { NavigationTarget } from '@shared/types'

interface UiState {
  route: NavigationTarget
  paletteOpen: boolean
  activityOpen: boolean
  sidebarCollapsed: boolean
  cameraActive: boolean
  navigate(route: NavigationTarget): void
  setPalette(open: boolean): void
  setActivity(open: boolean): void
  toggleSidebar(): void
  setCameraActive(active: boolean): void
}

export const useUi = create<UiState>((set) => ({
  route: 'home',
  paletteOpen: false,
  activityOpen: false,
  sidebarCollapsed: false,
  cameraActive: false,
  navigate: (route) => set({ route, paletteOpen: false }),
  setPalette: (paletteOpen) => set({ paletteOpen }),
  setActivity: (activityOpen) => set({ activityOpen }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setCameraActive: (cameraActive) => set({ cameraActive })
}))
