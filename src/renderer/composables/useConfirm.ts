import { reactive } from 'vue'

interface ConfirmOptions {
  title: string
  message: string
  confirmText?: string
  cancelText?: string
  type?: 'danger' | 'warning' | 'info'
}

interface ConfirmState extends ConfirmOptions {
  visible: boolean
  resolve: ((yes: boolean) => void) | null
}

const state = reactive<ConfirmState>({
  visible: false,
  title: '',
  message: '',
  confirmText: '确认',
  cancelText: '取消',
  type: 'info',
  resolve: null
})

export function useConfirmState() {
  return state
}

export function useConfirm() {
  function confirm(options: ConfirmOptions): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      state.title = options.title
      state.message = options.message
      state.confirmText = options.confirmText ?? '确认'
      state.cancelText = options.cancelText ?? '取消'
      state.type = options.type ?? 'info'
      state.resolve = resolve
      state.visible = true
    })
  }

  return { confirm }
}

export function _resolveConfirm(yes: boolean) {
  if (state.resolve) {
    state.resolve(yes)
    state.resolve = null
  }
  state.visible = false
}
