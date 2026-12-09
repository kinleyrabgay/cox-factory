"use client"

import { useEffect, useMemo, useState } from "react"
import type { GithubField, GithubItem, GithubRepoMeta, GithubUser } from "@shared"
import { githubEditApi } from "../lib/edit-api"
import { useGithubStore } from "../lib/github-store"

const NO_FIELDS: GithubField[] = []
const NO_ITEMS: GithubItem[] = []
const metaCache = new Map<string, GithubRepoMeta>()

/** Labels, milestones and assignable users of a repo (cached per session). `error` when GitHub refused. */
export function useRepoMeta(repo: string | undefined) {
  const [, bump] = useState(0)
  const [failed, setFailed] = useState<{ repo: string; message: string } | null>(null)
  useEffect(() => {
    if (!repo || !/^[^/\s]+\/[^/\s]+$/.test(repo) || metaCache.has(repo)) return
    let live = true
    githubEditApi
      .repoMeta(repo)
      .then((m) => {
        metaCache.set(repo, m)
        if (live) bump((n) => n + 1)
      })
      .catch((e: Error) => live && setFailed({ repo, message: e.message }))
    return () => {
      live = false
    }
  }, [repo])
  return { meta: repo ? metaCache.get(repo) : undefined, error: failed && failed.repo === repo ? failed.message : null }
}

/** Drop a repo's cached labels/milestones (after creating a label). */
export const forgetRepoMeta = (repo: string) => metaCache.delete(repo)

/** The board's editable fields (Priority, Iteration, Estimate…), from the project config or fetched once. */
export function useBoardFields(): GithubField[] {
  const fields = useGithubStore((s) => s.project?.fields)
  const statusId = useGithubStore((s) => s.project?.statusField.id)
  const [fetched, setFetched] = useState<GithubField[]>(NO_FIELDS)
  useEffect(() => {
    if (fields) return
    githubEditApi.fields().then(setFetched, () => undefined)
  }, [fields])
  const all = fields ?? fetched
  return useMemo(() => all.filter((f) => f.id !== statusId && f.type !== "OTHER"), [all, statusId])
}

/** Repos seen on the board's cards, most used first. */
export function useBoardRepos(): string[] {
  const items = useGithubStore((s) => s.board?.items) ?? NO_ITEMS
  return useMemo(() => {
    const count = new Map<string, number>()
    for (const i of items) if (i.repo) count.set(i.repo, (count.get(i.repo) ?? 0) + 1)
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([r]) => r)
  }, [items])
}

/** People seen on the board plus you: who a draft (no repo) can be assigned to. */
export function useBoardUsers(): GithubUser[] {
  const items = useGithubStore((s) => s.board?.items) ?? NO_ITEMS
  const viewer = useGithubStore((s) => s.board?.viewer)
  return useMemo(() => {
    const by = new Map<string, GithubUser>()
    if (viewer) by.set(viewer.login, viewer)
    for (const i of items) for (const a of i.assignees) by.set(a.login, a)
    return [...by.values()].sort((a, b) => a.login.localeCompare(b.login))
  }, [items, viewer])
}

/** Who can be @mentioned on a card: the repo's assignable people plus everyone already on the board. */
export function usePeople(repo: string | undefined): GithubUser[] {
  const { meta } = useRepoMeta(repo)
  const boardUsers = useBoardUsers()
  return useMemo(() => {
    const by = new Map<string, GithubUser>()
    for (const u of boardUsers) by.set(u.login, u)
    for (const u of meta?.assignees ?? []) by.set(u.login, u)
    return [...by.values()].sort((a, b) => a.login.localeCompare(b.login))
  }, [meta, boardUsers])
}
