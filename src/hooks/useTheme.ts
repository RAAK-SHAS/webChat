import { useSyncExternalStore } from 'react'

export const THEMES = ['violet', 'ocean', 'emerald', 'rose'] as const
export type PulseTheme = (typeof THEMES)[number]

const KEY = 'pulse-theme'
const listeners = new Set<() => void>()

function read(): PulseTheme {
  const v = localStorage.getItem(KEY) as PulseTheme | null
  return v && (THEMES as readonly string[]).includes(v) ? v : 'violet'
}

let current: PulseTheme = read()
document.documentElement.setAttribute('data-theme', current)

function setTheme(next: PulseTheme) {
  current = next
  localStorage.setItem(KEY, next)
  document.documentElement.setAttribute('data-theme', next)
  listeners.forEach(l => l())
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, () => current)
  return { theme, setTheme }
}
