/** Native HTML5 drag-and-drop of cards between and within columns. */
export const CARD_MIME = "application/x-cox-card"

let dragging: string | null = null
export const startDrag = (id: string) => {
  dragging = id
}
export const endDrag = () => {
  dragging = null
}

/**
 * Where a card dropped at `y` lands in a column's list: the id of the card it goes after
 * (null = top). The dragged card itself is skipped, so dropping it in place is a no-op.
 */
export function dropTarget(list: HTMLElement | null, y: number): string | null {
  if (!list) return null
  let after: string | null = null
  for (const el of list.querySelectorAll<HTMLElement>("[data-card-id]")) {
    const id = el.dataset.cardId!
    if (id === dragging) continue
    const r = el.getBoundingClientRect()
    if (y > r.top + r.height / 2) after = id
  }
  return after
}
