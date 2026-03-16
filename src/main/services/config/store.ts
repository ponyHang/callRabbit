import Store from 'electron-store'
import { DEFAULT_CONFIG } from '../../../shared/constants'
import type { AppConfig } from '../../../shared/types'

const store = new Store<AppConfig>({
  name: 'gorabbit-config',
  defaults: DEFAULT_CONFIG
})

export function getConfig<K extends keyof AppConfig>(key: K): AppConfig[K] {
  return store.get(key)
}

export function setConfig<K extends keyof AppConfig>(key: K, value: AppConfig[K]): void {
  store.set(key, value)
}

export function getAllConfig(): AppConfig {
  return store.store
}
