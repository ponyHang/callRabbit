import type { BrowserWindow } from 'electron'

let _sender: BrowserWindow | null = null

export const WorkflowContext = {
  setSender(w: BrowserWindow): void {
    _sender = w
  },
  getSender(): BrowserWindow | null {
    return _sender
  }
}
