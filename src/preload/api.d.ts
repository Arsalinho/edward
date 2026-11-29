import type { EdwardApi } from '../shared/api'

declare global {
  interface Window {
    edward: EdwardApi
  }
}

export {}
