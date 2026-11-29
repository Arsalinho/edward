import { lazy, Suspense, useEffect } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import type { NavigationTarget } from '@shared/types'
import { useAppBootstrap } from './app/useAppBootstrap'
import { useSettings } from './stores/settingsStore'
import { useUi } from './stores/uiStore'
import { TitleBar } from './components/layout/TitleBar'
import { Sidebar } from './components/layout/Sidebar'
import { Toaster } from './components/overlays/Toaster'
import { PermissionDialog } from './components/overlays/PermissionDialog'
import { CommandPalette } from './components/overlays/CommandPalette'
import { ActivityCenter } from './components/overlays/ActivityCenter'
import { Spinner } from './components/ui/Feedback'
import { ErrorBoundary } from './components/ErrorBoundary'
import { HomePage } from './features/home/HomePage'
import { ChatPage } from './features/chat/ChatPage'

const loaders = {
  editor: () => import('./features/editor/EditorPage'),
  system: () => import('./features/system/SystemPage'),
  spotify: () => import('./features/spotify/SpotifyPage'),
  youtube: () => import('./features/youtube/YouTubePage'),
  camera: () => import('./features/camera/CameraPage'),
  memory: () => import('./features/memory/MemoryPage'),
  settings: () => import('./features/settings/SettingsPage')
}
const EditorPage = lazy(loaders.editor)
const SystemPage = lazy(loaders.system)
const SpotifyPage = lazy(loaders.spotify)
const YouTubePage = lazy(loaders.youtube)
const CameraPage = lazy(loaders.camera)
const MemoryPage = lazy(loaders.memory)
const SettingsPage = lazy(loaders.settings)

/** Precarga las secciones en segundo plano para que la navegación sea instantánea. */
function preloadPages(): void {
  const run = () => Object.values(loaders).forEach((load) => void load().catch(() => undefined))
  window.requestIdleCallback(run, { timeout: 3000 })
}

function Page({ route }: { route: NavigationTarget }) {
  switch (route) {
    case 'home':
      return <HomePage />
    case 'chat':
      return <ChatPage />
    case 'editor':
      return <EditorPage />
    case 'system':
      return <SystemPage />
    case 'spotify':
      return <SpotifyPage />
    case 'youtube':
      return <YouTubePage />
    case 'camera':
      return <CameraPage />
    case 'memory':
      return <MemoryPage />
    case 'settings':
      return <SettingsPage />
  }
}

function PageFallback() {
  return (
    <div className="grid h-full place-items-center">
      <div className="flex items-center gap-3 text-sm text-muted">
        <Spinner /> Cargando…
      </div>
    </div>
  )
}

export function App() {
  useAppBootstrap()
  useEffect(preloadPages, [])
  const route = useUi((s) => s.route)
  const loaded = useSettings((s) => s.loaded)
  const animation = useSettings((s) => s.settings.appearance.animation)

  return (
    <MotionConfig reducedMotion={animation === 'off' ? 'always' : 'never'} transition={animation === 'reduced' ? { duration: 0.12 } : undefined}>
      <div className="relative flex h-full flex-col">
        <div className="ambient">
          <div className="orb" />
          <div className="grain" />
        </div>
        <TitleBar />
        <div className="relative z-10 flex min-h-0 flex-1">
          <Sidebar />
          <main className="relative min-w-0 flex-1" data-testid={`page-${route}`}>
            {loaded ? (
              <AnimatePresence mode="wait">
                <motion.div
                  key={route}
                  className="absolute inset-0"
                  initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, y: -6, filter: 'blur(3px)' }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                >
                  <ErrorBoundary key={route}>
                    <Suspense fallback={<PageFallback />}>
                      <Page route={route} />
                    </Suspense>
                  </ErrorBoundary>
                </motion.div>
              </AnimatePresence>
            ) : (
              <PageFallback />
            )}
          </main>
        </div>
        <ActivityCenter />
        <CommandPalette />
        <PermissionDialog />
        <Toaster />
      </div>
    </MotionConfig>
  )
}
