"use client"

import { toast } from "sonner"
import type { GithubItem, GithubItemDetail } from "@shared"
import { githubEditApi, type BulkInput, type ItemPatch, type NewCardInput } from "./edit-api"
import { loadBoard, loadDetail } from "./actions"
import { setGithub, useGithubStore } from "./github-store"

const message = (e: unknown) => (e as Error).message

/** Put a server-returned card into the board (replace, or add when new) and the detail cache. */
export function applyDetail(detail: GithubItemDetail) {
  const { item } = detail
  setGithub((s) => {
    const items = s.board?.items ?? []
    const has = items.some((i) => i.id === item.id)
    return {
      board: s.board ? { ...s.board, items: has ? items.map((i) => (i.id === item.id ? item : i)) : [item, ...items] } : s.board,
      details: { ...s.details, [item.id]: detail },
    }
  })
}

/** Run a write; toast the server's message on failure. Returns the result, or undefined on failure. */
async function guard<T>(run: () => Promise<T>): Promise<T | undefined> {
  try {
    return await run()
  } catch (e) {
    toast.error(message(e))
    return undefined
  }
}

export async function createCard(input: NewCardInput): Promise<GithubItem | undefined> {
  const detail = await guard(() => githubEditApi.create(input))
  if (!detail) return undefined
  applyDetail(detail)
  toast.success("Card created")
  return detail.item
}

export async function addExistingCard(url: string, status?: string): Promise<GithubItem | undefined> {
  const detail = await guard(() => githubEditApi.addExisting(url, status))
  if (!detail) return undefined
  applyDetail(detail)
  toast.success("Added to the board")
  return detail.item
}

/** Edit one card. Returns true on success. */
export async function editItem(id: string, patch: ItemPatch): Promise<boolean> {
  const detail = await guard(() => githubEditApi.patch(id, patch))
  if (!detail) return false
  applyDetail(detail)
  return true
}

/**
 * Move a card to a column, after another card (null = top). Optimistic: the board updates at once and
 * is rolled back with a toast when GitHub refuses.
 */
export async function moveItem(id: string, column: string, after: string | null) {
  const before = useGithubStore.getState().board
  if (!before) return
  const moving = before.items.find((i) => i.id === id)
  if (!moving || after === id) return
  const rest = before.items.filter((i) => i.id !== id)
  const moved: GithubItem = { ...moving, statusId: column }
  const at = after ? rest.findIndex((i) => i.id === after) + 1 : rest.findIndex((i) => i.statusId === column)
  const items = at < 0 ? [...rest, moved] : [...rest.slice(0, at), moved, ...rest.slice(at)]
  setGithub({ board: { ...before, items } })
  try {
    await githubEditApi.move(id, column, after)
  } catch (e) {
    setGithub((s) => ({ board: s.board ? { ...s.board, items: before.items } : s.board }))
    toast.error(message(e))
  }
}

export async function addComment(id: string, body: string): Promise<boolean> {
  if (!(await guard(() => githubEditApi.addComment(id, body)))) return false
  await loadDetail(id)
  return true
}

export async function editComment(id: string, cid: string, body: string): Promise<boolean> {
  if (!(await guard(() => githubEditApi.editComment(id, cid, body)))) return false
  await loadDetail(id)
  return true
}

export async function deleteComment(id: string, cid: string): Promise<boolean> {
  if (!(await guard(() => githubEditApi.deleteComment(id, cid)))) return false
  await loadDetail(id)
  return true
}

export async function convertToIssue(id: string, repo: string): Promise<boolean> {
  const detail = await guard(() => githubEditApi.convert(id, repo))
  if (!detail) return false
  applyDetail(detail)
  toast.success("Converted to an issue")
  return true
}

export async function archiveItem(id: string, archived: boolean): Promise<boolean> {
  if (!(await guard(() => githubEditApi.archive(id, archived)))) return false
  toast.success(archived ? "Archived" : "Restored")
  await loadBoard(true)
  return true
}

function forget(ids: string[]) {
  setGithub((s) => ({
    openItemId: s.openItemId && ids.includes(s.openItemId) ? null : s.openItemId,
    selected: s.selected.filter((x) => !ids.includes(x)),
  }))
}

/** Take the card off the board. The issue stays on GitHub; a draft is gone. */
export async function removeItem(id: string): Promise<boolean> {
  if (!(await guard(() => githubEditApi.remove(id)))) return false
  forget([id])
  toast.success("Removed from the board")
  await loadBoard(true)
  return true
}

/** Delete the issue on GitHub (irreversible). `confirm` must be its exact title. */
export async function deleteIssue(id: string, confirm: string): Promise<boolean> {
  if (!(await guard(() => githubEditApi.deleteIssue(id, confirm)))) return false
  forget([id])
  toast.success("Issue deleted on GitHub")
  await loadBoard(true)
  return true
}

export async function setSubIssue(id: string, child: string, remove = false): Promise<boolean> {
  if (!(await guard(() => githubEditApi.subIssue(id, child, remove)))) return false
  await loadDetail(id)
  void loadBoard(true)
  return true
}

/** Run a bulk edit. Per-card failures are toasted together; the board reloads. Returns the failed ids. */
export async function bulkEdit(input: BulkInput, verb: string): Promise<string[] | undefined> {
  const res = await guard(() => githubEditApi.bulk(input))
  if (!res) return undefined
  const failed = res.results.filter((r) => !r.ok)
  const items = useGithubStore.getState().board?.items ?? []
  if (failed.length < res.results.length) toast.success(`${verb}: ${res.results.length - failed.length} of ${res.results.length} cards`)
  for (const f of failed) {
    const item = items.find((i) => i.id === f.id)
    toast.error(`${item?.title ?? f.id}: ${f.error ?? "failed"}`)
  }
  if (input.remove) forget(res.results.filter((r) => r.ok).map((r) => r.id))
  await loadBoard(true)
  return failed.map((f) => f.id)
}
