/** Selectors for the floating chrome drawn over the Team canvas. */
const SIDEBAR = '[data-slot="sidebar-container"]'
const BOT_PANEL = "[data-bot-panel]"

const GAP = 24
const TOP_BAR = 64
const COMMAND_BAR = 110

export type Insets = { top: number; right: number; bottom: number; left: number }

/**
 * Space the floating top bar, bot panel and command bar take inside the Team canvas, so the team
 * fits in what's visible. The canvas fills the page panel beside the sidebar, so the sidebar
 * itself never covers it.
 */
export function chromeInsets(): Insets {
  const canvas = document.querySelector<HTMLElement>(".react-flow")?.getBoundingClientRect()
  const right = canvas ? canvas.right : window.innerWidth
  const panel = document.querySelector<HTMLElement>(BOT_PANEL)?.getBoundingClientRect()
  return {
    top: TOP_BAR,
    bottom: COMMAND_BAR,
    left: GAP,
    right: panel && panel.width > 0 ? Math.max(GAP, right - panel.left + GAP) : GAP,
  }
}

export const toPadding = (i: Insets) => ({
  top: `${Math.round(i.top)}px`,
  right: `${Math.round(i.right)}px`,
  bottom: `${Math.round(i.bottom)}px`,
  left: `${Math.round(i.left)}px`,
}) as const

export const CHROME_SELECTORS = { SIDEBAR, BOT_PANEL }
