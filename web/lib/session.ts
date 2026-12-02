import { TOKEN_QUERY } from "@shared"
import { TOKEN_STORAGE_KEY } from "@/lib/constants"
import { useAppStore } from "@/lib/store/app-store"

/** Read the session token from the URL once, keep it in sessionStorage, and strip it from the address bar. */
export function initSessionToken(): string {
  const url = new URL(window.location.href)
  let token = url.searchParams.get(TOKEN_QUERY) ?? ""
  if (token) {
    try {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token)
    } catch {}
    url.searchParams.delete(TOKEN_QUERY)
    window.history.replaceState(null, "", url)
  } else {
    try {
      token = sessionStorage.getItem(TOKEN_STORAGE_KEY) ?? ""
    } catch {}
  }
  useAppStore.setState({ token, tokenChecked: true })
  return token
}

/** The owner's token was refused: forget it (a reload must not retry it) and stop talking to the server. */
export function endSession() {
  if (useAppStore.getState().sessionEnded) return
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {}
  useAppStore.setState({ sessionEnded: true, connected: false })
}
