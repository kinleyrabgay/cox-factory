import type { GithubField, GithubItemDetail, GithubRepoMeta } from "@shared"
import { request } from "@/lib/api/client"

const seg = encodeURIComponent

/** Value written to a board field: option / iteration name, number, date (YYYY-MM-DD), text; null clears it. */
export type FieldWrite = string | number | null

/** Body of PATCH /github/items/:id (and the `edit` of a bulk call). */
export interface ItemPatch {
  title?: string
  body?: string
  status?: string
  fields?: Record<string, FieldWrite>
  addAssignees?: string[]
  removeAssignees?: string[]
  addLabels?: string[]
  removeLabels?: string[]
  milestone?: string | null
  state?: "open" | "closed"
}

export interface NewCardInput {
  title: string
  body?: string
  repo?: string
  status?: string
  assignees?: string[]
  labels?: string[]
  milestone?: string
  fields?: Record<string, FieldWrite>
}

export interface BulkInput {
  itemIds: string[]
  edit?: ItemPatch
  column?: string
  archive?: boolean
  remove?: true
}

export interface BulkResult {
  results: { id: string; ok: boolean; error?: string }[]
}

/** Raw write calls. Use `edit-actions.ts` for the versions that update the board and toast errors. */
export const githubEditApi = {
  fields: () => request<GithubField[]>("GET", "/github/fields"),
  repoMeta: (repo: string) => {
    const [owner, name] = repo.split("/")
    return request<GithubRepoMeta>("GET", `/github/repos/${seg(owner ?? "")}/${seg(name ?? "")}`)
  },
  create: (input: NewCardInput) => request<GithubItemDetail>("POST", "/github/cards", input),
  addExisting: (url: string, status?: string) => request<GithubItemDetail>("POST", "/github/cards/add", { url, status }),
  patch: (id: string, patch: ItemPatch) => request<GithubItemDetail>("PATCH", `/github/items/${seg(id)}`, patch),
  move: (id: string, column: string, after: string | null) => request("POST", `/github/items/${seg(id)}/move`, { column, after }),
  addComment: (id: string, body: string) => request("POST", `/github/items/${seg(id)}/comments`, { body }),
  editComment: (id: string, cid: string, body: string) => request("PATCH", `/github/items/${seg(id)}/comments/${seg(cid)}`, { body }),
  deleteComment: (id: string, cid: string) => request("DELETE", `/github/items/${seg(id)}/comments/${seg(cid)}`),
  convert: (id: string, repo: string) => request<GithubItemDetail>("POST", `/github/items/${seg(id)}/convert`, { repo }),
  archive: (id: string, archived: boolean) => request("POST", `/github/items/${seg(id)}/archive`, { archived }),
  remove: (id: string) => request("DELETE", `/github/items/${seg(id)}`),
  deleteIssue: (id: string, confirm: string) => request("POST", `/github/items/${seg(id)}/delete-issue`, { confirm }),
  subIssue: (id: string, child: string, remove = false) => request("POST", `/github/items/${seg(id)}/sub-issues`, { child, remove }),
  bulk: (input: BulkInput) => request<BulkResult>("POST", "/github/bulk", input),
}
