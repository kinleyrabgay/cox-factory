/**
 * Stale-while-revalidate across reloads: pages show the last data they had at once (from this
 * browser's storage) and refresh in the background. Each Cox project runs on its own port, so the
 * storage is already per project. Storage can be unavailable (private mode, blocked): then nothing
 * is cached and pages just load as before.
 */
const PREFIX = "cox.swr."

export function readCache<T>(key: string, maxAgeMs = 7 * 24 * 3600_000): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (!raw) return null
    const { at, value } = JSON.parse(raw) as { at: number; value: T }
    return Date.now() - at < maxAgeMs ? value : null
  } catch {
    return null
  }
}

export function writeCache<T>(key: string, value: T): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), value }))
  } catch {
    // Full or blocked storage: the page still works, it just loads fresh next time.
  }
}
