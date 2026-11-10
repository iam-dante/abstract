import type { AbstractApi } from '../shared/ipc'

declare global {
  interface Window {
    abstractApp: AbstractApi
  }
}
