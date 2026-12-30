import type { PerchApi } from './index'

declare global {
  interface Window {
    perchApi: PerchApi
  }
}

export {}
