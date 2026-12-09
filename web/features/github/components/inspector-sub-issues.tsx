"use client"

import { useState } from "react"
import { ArrowUpIcon, PlusIcon, XIcon } from "lucide-react"
import type { GithubItem, GithubItemDetail } from "@shared"
import { Dropdown } from "@/components/kit/dropdown"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ToneBadge } from "@/components/kit/badge"
import { setGithub, useGithubStore } from "../lib/github-store"
import { setSubIssue } from "../lib/edit-actions"
import { itemRef } from "../lib/board-view"

const NO_ITEMS: GithubItem[] = []
const ISSUE_URL = /^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/\d+/

/** Sub-issues of an issue (add by URL or by picking a card, remove), and its parent. */
export function SubIssues({ item, detail }: { item: GithubItem; detail: GithubItemDetail }) {
  const items = useGithubStore((s) => s.board?.items) ?? NO_ITEMS
  const [adding, setAdding] = useState(false)
  const [url, setUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const subs = detail.subIssues ?? []
  const taken = new Set([item.id, ...subs.map((s) => s.id)])
  const candidates = items.filter((i) => i.type === "Issue" && !taken.has(i.id))

  const add = async (child: string) => {
    setBusy(true)
    if (await setSubIssue(item.id, child)) {
      setAdding(false)
      setUrl("")
    }
    setBusy(false)
  }

  return (
    <div className="space-y-2">
      {detail.parent && (
        <a href={detail.parent.url} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowUpIcon className="size-3.5" /> Parent: <span className="font-mono">#{detail.parent.number}</span>
          <span className="truncate text-foreground/80">{detail.parent.title}</span>
        </a>
      )}
      {subs.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-xl border">
          {subs.map((s) => {
            const onBoard = items.find((i) => i.id === s.id)
            return (
              <li key={s.id} className="flex items-center gap-2 px-3 py-1.5 text-[13px]">
                <a
                  href={s.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="flex min-w-0 flex-1 items-center gap-2 hover:underline"
                  onClick={(e) => {
                    if (onBoard) {
                      e.preventDefault()
                      setGithub({ openItemId: onBoard.id })
                    }
                  }}
                >
                  <span className="font-mono text-xs text-muted-foreground">#{s.number}</span>
                  <span className="truncate">{s.title}</span>
                </a>
                <ToneBadge size="sm" tone={s.state === "CLOSED" ? "neutral" : "success"} className="capitalize">
                  {s.state.toLowerCase()}
                </ToneBadge>
                <Button size="icon-xs" variant="ghost" aria-label={`Remove sub-issue #${s.number}`} disabled={busy} onClick={() => void setSubIssue(item.id, s.id, true)}>
                  <XIcon />
                </Button>
              </li>
            )
          })}
        </ul>
      )}
      {adding ? (
        <div className="space-y-2 rounded-xl border p-2.5">
          <Dropdown<string>
            hint="Find a card"
            placeholder="Pick a card on this board"
            datas={candidates.map((c) => ({ value: c.id, label: c.title, sublabel: itemRef(c) }))}
            onSelect={(v) => void add(v as string)}
            disabled={busy}
            className="h-8 rounded-xl text-[13px]"
          />
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              if (ISSUE_URL.test(url.trim())) void add(url.trim())
            }}
          >
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="…or paste an issue URL" aria-label="Sub-issue URL" className="h-8 rounded-xl text-[13px]" />
            <Button type="submit" size="sm" disabled={busy || !ISSUE_URL.test(url.trim())}>
              Add
            </Button>
          </form>
          <Button size="xs" variant="ghost" onClick={() => setAdding(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
          <PlusIcon data-icon="inline-start" /> Add sub-issue
        </Button>
      )}
    </div>
  )
}
