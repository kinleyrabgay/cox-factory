"use client"

import { useEffect, useState } from "react"
import { BookOpenIcon } from "lucide-react"
import { WikiSkeleton } from "../ba-skeletons"
import { LinkWikiForm } from "./link-wiki-form"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ErrorBoundary } from "@/components/shared/error-boundary"
import { BaView, useBaStore } from "@/features/ba/lib/ba-route"
import { confirmLeave, sameName, useWikiStore, validPageName } from "@/features/ba/lib/wiki-api"
import { WikiTree } from "./wiki-tree"
import { WikiReader, useWikiPage } from "./wiki-reader"
import { WikiEditor } from "./wiki-editor"

function Notice({ icon: Icon, title, children, action }: { icon: React.ComponentType; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="absolute inset-0 grid place-items-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Icon />
          </EmptyMedia>
          <EmptyTitle>{title}</EmptyTitle>
          <EmptyDescription>{children}</EmptyDescription>
        </EmptyHeader>
        {action}
      </Empty>
    </div>
  )
}

export function WikiPage() {
  return (
    <ErrorBoundary label="wiki">
      <WikiBody />
    </ErrorBoundary>
  )
}

function WikiBody() {
  const wikis = useWikiStore((s) => s.wikis)
  const loaded = useWikiStore((s) => s.loaded)
  const error = useWikiStore((s) => s.error)
  const parts = useBaStore((s) => s.parts)
  const go = useBaStore((s) => s.go)
  const [wantId, wantPage] = parts

  // Edit modes are tied to the route they started on, so back/forward leaves them.
  const routeKey = `${wantId ?? ""}/${wantPage ?? ""}`
  const [editKey, setEditKey] = useState<string | null>(null)
  const [newDraft, setNewDraft] = useState<{ wiki: string; name: string; key: string } | null>(null)
  const editing = editKey === routeKey
  const creating = newDraft && newDraft.key === routeKey ? newDraft : null
  const setEditing = (on: boolean) => setEditKey(on ? routeKey : null)
  const setCreating = (c: { wiki: string; name: string } | null) => setNewDraft(c && { ...c, key: routeKey })
  const [naming, setNaming] = useState(false)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    void useWikiStore.getState().load()
  }, [])

  // Which page is open: the URL's, else the first wiki's Home (or first page).
  // With no page in the URL, open the first wiki that has pages (a linked wiki can be empty or failing).
  const info = wikis.find((w) => w.id === wantId) ?? (wantId ? undefined : (wikis.find((w) => w.pages.length > 0) ?? wikis[0]))
  const fallback = info?.pages.find((p) => sameName(p.name, "Home")) ?? info?.pages[0]
  const page = creating ? creating.name : wantPage ?? fallback?.name
  const wikiId = creating ? creating.wiki : info?.id

  const open = (wiki: string, name: string) => {
    if (!confirmLeave()) return
    setEditing(false)
    setCreating(null)
    go(BaView.Wiki, [wiki, name])
  }

  const target = info ?? wikis[0]
  const reading = useWikiPage(wikiId && !creating ? wikiId : "", wikiId && !creating && page ? page : "", nonce)
  const fetchable = !!wikiId && !!page && !creating

  if (!loaded) return <WikiSkeleton />
  if (error && wikis.length === 0)
    return (
      <Notice icon={BookOpenIcon} title="Can't read the wiki" action={<Button size="sm" onClick={() => void useWikiStore.getState().load()}>Try again</Button>}>
        {error}
      </Notice>
    )
  if (wikis.length === 0)
    return (
      <Notice
        icon={BookOpenIcon}
        title="No wiki linked yet"
        action={<LinkWikiForm />}
      >
        Paste the GitHub wiki of any repo (it doesn&apos;t have to be this project&apos;s) to read, search and edit it here. You can link several; they are also listed in Settings → Links.
      </Notice>
    )

  const selected = wikiId && page ? { wiki: wikiId, page } : null

  let main: React.ReactNode
  if (creating)
    main = (
      <WikiEditor
        key={`new/${creating.wiki}/${creating.name}`}
        wiki={creating.wiki}
        name={creating.name}
        initial=""
        isNew
        onCancel={() => confirmLeave() && setCreating(null)}
        onSaved={() => {
          const c = creating
          setCreating(null)
          void useWikiStore.getState().load()
          go(BaView.Wiki, [c.wiki, c.name])
        }}
      />
    )
  else if (!info)
    main = <Notice icon={BookOpenIcon} title="Wiki not found">No linked wiki is called &quot;{wantId}&quot;. Pick a page on the left.</Notice>
  else if (!page)
    main = <Notice icon={BookOpenIcon} title="No pages yet">{info.error ?? "Create the first page with New page."}</Notice>
  else if (editing && reading.page)
    main = (
      <WikiEditor
        key={`${info.id}/${reading.page.name}`}
        wiki={info.id}
        name={reading.page.name}
        initial={reading.page.text}
        isNew={false}
        onCancel={() => confirmLeave() && setEditing(false)}
        onSaved={() => {
          setEditing(false)
          setNonce((n) => n + 1)
          void useWikiStore.getState().load()
        }}
      />
    )
  else if (fetchable)
    main = (
      <WikiReader
        info={info}
        loaded={reading.page}
        error={reading.error}
        onEdit={() => setEditing(true)}
        onDeleted={() => {
          void useWikiStore.getState().load()
          go(BaView.Wiki, [info.id])
        }}
      />
    )

  return (
    <div className="absolute inset-0 flex">
      <WikiTree wikis={wikis} selected={selected} onOpen={open} onNew={() => confirmLeave() && setNaming(true)} />
      <div className="flex min-w-0 flex-1 flex-col">{main}</div>
      {naming && <NameDialog
        open
        wikis={wikis.map((w) => w.id)}
        defaultWiki={target?.id ?? ""}
        taken={(w, n) => !!wikis.find((x) => x.id === w)?.pages.some((p) => sameName(p.name, n))}
        onClose={() => setNaming(false)}
        onCreate={(w, n) => {
          setNaming(false)
          setEditing(false)
          setCreating({ wiki: w, name: n })
        }}
      />}
    </div>
  )
}

function NameDialog({
  open,
  wikis,
  defaultWiki,
  taken,
  onClose,
  onCreate,
}: {
  open: boolean
  wikis: string[]
  defaultWiki: string
  taken: (wiki: string, name: string) => boolean
  onClose: () => void
  onCreate: (wiki: string, name: string) => void
}) {
  const [name, setName] = useState("")
  const [wiki, setWiki] = useState(defaultWiki)
  const n = name.trim()
  const problem = !n
    ? null
    : !validPageName(n)
      ? "Use letters, digits, spaces and . , ( ) ' & + - only."
      : taken(wiki, n)
        ? "A page with that name already exists."
        : null
  const ok = !!n && !problem && !!wiki
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (ok) onCreate(wiki, n)
          }}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle>New page</DialogTitle>
            <DialogDescription>Name it the way it should read in the wiki, for example &quot;Release notes&quot;.</DialogDescription>
          </DialogHeader>
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Page name" aria-label="Page name" className="text-[13px]" />
          {wikis.length > 1 && (
            <select
              value={wiki}
              onChange={(e) => setWiki(e.target.value)}
              aria-label="Wiki"
              className="h-9 w-full rounded-md border bg-transparent px-2 text-[13px]"
            >
              {wikis.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          )}
          {problem && <p className="text-xs text-danger-ink">{problem}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ok}>
              Start writing
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
