import type { PyraApi } from '../shared/ipc'

declare global {
  interface Window {
    pyra: PyraApi
  }
}
