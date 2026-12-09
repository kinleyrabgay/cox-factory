/**
 * The business-analysis UI lives under `#/ba/...` in the same app as the dev UI (`#/...`):
 *
 *   #/ba/projects   #/ba/stories[/<id>]   #/ba/board[/<itemId>]   #/ba/asana[/<taskGid>]   #/ba/team
 *   #/ba/wiki[/<repo>/<page>]   #/ba/chat   #/ba/settings[/<section>]
 *
 * It has its own store and route sync, so the dev UI's state is never touched.
 */
export enum BaView {
  Projects = "projects",
  Stories = "stories",
  Board = "board",
  Asana = "asana",
  Team = "team",
  Wiki = "wiki",
  Chat = "chat",
  Settings = "settings",
}

export const BA_PREFIX = "#/ba"
const VIEWS = new Set<string>(Object.values(BaView))
export const DEFAULT_BA_VIEW = BaView.Stories

export interface BaRoute {
  view: BaView
  parts: string[]
}

/** True for `#/ba` and anything under it. */
export const isBaHash = (hash: string) => hash === BA_PREFIX || hash.startsWith(`${BA_PREFIX}/`) || hash.startsWith(`${BA_PREFIX}?`)

export function parseBaHash(hash: string): BaRoute {
  const path = hash.slice(BA_PREFIX.length).split("?")[0] ?? ""
  const [first, ...parts] = path.split("/").filter(Boolean).map(decodeURIComponent)
  const view = first && VIEWS.has(first) ? (first as BaView) : DEFAULT_BA_VIEW
  return { view, parts: first && VIEWS.has(first) ? parts : [] }
}

export function baHash(route: BaRoute): string {
  return `${BA_PREFIX}/${[route.view, ...route.parts].map(encodeURIComponent).join("/")}`
}

