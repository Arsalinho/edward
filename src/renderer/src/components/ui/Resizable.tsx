import type { ReactNode } from 'react'
import { Group, Panel, Separator, useDefaultLayout, type LayoutStorage } from 'react-resizable-panels'
import { cn } from '../../lib/utils'

/** localStorage protegido: si no está disponible, el diseño simplemente no se recuerda. */
const safeStorage: LayoutStorage = {
  getItem(key) {
    try {
      return window.localStorage.getItem(key)
    } catch {
      return null
    }
  },
  setItem(key, value) {
    try {
      window.localStorage.setItem(key, value)
    } catch {
      /* sin persistencia */
    }
  }
}

/** Grupo de paneles redimensionables que recuerda su distribución. */
export function ResizableGroup({
  id,
  children,
  className,
  orientation = 'horizontal'
}: {
  id: string
  children: ReactNode
  className?: string
  orientation?: 'horizontal' | 'vertical'
}) {
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({ id: `edward-${id}`, storage: safeStorage })
  return (
    <Group id={id} orientation={orientation} defaultLayout={defaultLayout} onLayoutChanged={onLayoutChanged} className={cn('h-full w-full', className)}>
      {children}
    </Group>
  )
}

export { Panel as ResizablePanel }

export function ResizeHandle({ vertical }: { vertical?: boolean }) {
  return (
    <Separator
      className={cn(
        'group relative flex items-center justify-center outline-none',
        vertical ? 'h-3 cursor-row-resize' : 'w-3 cursor-col-resize'
      )}
    >
      <span
        className={cn(
          'rounded-full bg-line transition-all group-hover:bg-[rgb(var(--accent-rgb)/0.6)] group-data-[separator=active]:bg-accent',
          vertical ? 'h-1 w-10' : 'h-10 w-1'
        )}
      />
    </Separator>
  )
}
