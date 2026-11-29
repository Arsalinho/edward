import { Component, type ReactNode } from 'react'
import { Bug } from 'lucide-react'
import { Button } from './ui/Button'

interface State {
  error: Error | null
}

/** Evita que un fallo en una sección tumbe toda la interfaz. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error('Error en la interfaz', error)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="grid h-full place-items-center p-8">
        <div className="glass max-w-md rounded-3xl p-8 text-center">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[color-mix(in_srgb,var(--danger)_15%,transparent)] text-danger">
            <Bug size={22} />
          </div>
          <div className="font-display text-lg font-semibold">Algo ha fallado en esta sección</div>
          <p className="selectable mt-2 text-sm break-words text-muted">{this.state.error.message}</p>
          <Button className="mt-5" variant="primary" onClick={() => this.setState({ error: null })}>
            Reintentar
          </Button>
        </div>
      </div>
    )
  }
}
