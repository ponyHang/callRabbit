import type { BrowserWindow } from 'electron'
import type { StreamFunctionV2 } from './provider'

interface DispatchRuntimeContextValue {
  conversationId: string
  sender?: BrowserWindow | null
  provider: StreamFunctionV2
  model: string
}

let currentContext: DispatchRuntimeContextValue | null = null

export const DispatchRuntimeContext = {
  set(value: DispatchRuntimeContextValue): void {
    currentContext = value
  },
  get(): DispatchRuntimeContextValue | null {
    return currentContext
  },
  clear(): void {
    currentContext = null
  }
}
