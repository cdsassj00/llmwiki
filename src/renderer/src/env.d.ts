/// <reference types="vite/client" />
import type { WikiAPI } from '../../shared/types'

declare global {
  interface Window {
    wiki: WikiAPI
  }
}

export {}
