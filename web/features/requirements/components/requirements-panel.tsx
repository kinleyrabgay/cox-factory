"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { ClipboardListIcon, Loader2Icon, PencilIcon, RocketIcon, SparklesIcon, Trash2Icon } from "lucide-react"
import type { RequirementsPack, RequirementsPackDetail } from "@shared"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { Markdown } from "@/components/shared/markdown"
import { cn } from "@/lib/utils"
import { useIsMember } from "@/features/room/lib/room-store"
import { useAppStore } from "@/lib/store/app-store"
import { requirementsApi, useRequirementsStore } from "../lib/requirements-store"

const SHOWN = 5

/**
 * Business-analyst mode: the analyst turns an idea into a requirements pack (problem, users, flows,
 * user stories, rules, open questions). Nothing is built until you start a goal from it.
 * The same packs as `cox ba`; they live in `.cox/requirements/` and are shared through git.
 */
/** `title` / `subtitle`: the BA UI's wording ("Stories"); the dev Inbox keeps "Requirements". */
export function RequirementsPanel({ title = "Requirements", subtitle = "Business analyst · builds nothing until you start a goal" }: { title?: string; subtitle?: string } = {}) {
  const bots = useAppStore((s) => s.bots)
  const hasAnalyst = bots.some((b) => ["analyst", "ba", "business-analyst", "business analyst"].includes(b.role.toLowerCase()))
  const packs = useRequirementsStore((s) => s.packs)
  const loaded = useRequirementsStore((s) => s.loaded)
  const load = useRequirementsStore((s) => s.load)
  const member = useIsMember()
  const [idea, setIdea] = useState("")
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)

  useEffect(() => {
    if (!loaded) void load()
  }, [loaded, load])

  if (!hasAnalyst && !packs.length) return null

  const write = async () => {
    const text = idea.trim()
    if (!text) return
    setBusy(true)
    try {
      const p = await requirementsApi.create(text)
      setIdea("")
      toast.success(`${p.id}: the business analyst is on it.`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const shown = all ? packs : packs.slice(0, SHOWN)

  return (
    <section aria-labelledby="ba-title" className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h2 id="ba-title" className="flex shrink-0 items-center gap-2 text-sm font-semibold">
          <ClipboardListIcon className="size-4 text-muted-foreground" aria-hidden /> {title}
        </h2>
        <span className="text-xs text-muted-foreground">{subtitle}</span>
      </div>

      {!member && hasAnalyst && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            void write()
          }}
        >
          <label htmlFor="ba-idea" className="sr-only">
            Idea or request for the business analyst
          </label>
          <Textarea
            id="ba-idea"
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void write()
            }}
            placeholder="An idea, a client note, a request… The analyst writes the problem, users, user stories with acceptance criteria and the open questions."
            className="min-h-20 resize-y"
          />
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={!idea.trim() || busy}>
              {busy ? <Loader2Icon data-icon="inline-start" className="animate-spin" /> : <SparklesIcon data-icon="inline-start" />} Write requirements
            </Button>
          </div>
        </form>
      )}

      {packs.length > 0 && (
        <ul className="divide-y rounded-xl border bg-surface">
          {shown.map((p) => (
            <PackRow key={p.id} pack={p} onOpen={() => setOpen(p.id)} />
          ))}
        </ul>
      )}
      {packs.length > SHOWN && (
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${packs.length}`}
        </Button>
      )}
      {open && <PackSheet key={open} id={open} onClose={() => setOpen(null)} readOnly={member} />}
    </section>
  )
}

const STATE: Record<RequirementsPack["state"], { label: string; cls: string }> = {
  writing: { label: "Writing…", cls: "text-brand-ink" },
  ready: { label: "Ready", cls: "text-muted-foreground" },
  failed: { label: "Failed", cls: "tone-danger tone-text" },
}

function PackRow({ pack: p, onOpen }: { pack: RequirementsPack; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-3 py-2 text-left outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring/50">
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{p.id}</span>
        <span className="min-w-0 flex-1 truncate text-sm">{p.title}</span>
        {p.goalId && <span className="shrink-0 text-xs text-muted-foreground">→ {p.goalId}</span>}
        <span className={cn("flex shrink-0 items-center gap-1 text-xs", STATE[p.state].cls)}>
          {p.state === "writing" && <Loader2Icon className="size-3 animate-spin" aria-hidden />}
          {STATE[p.state].label}
        </span>
      </button>
    </li>
  )
}

function PackSheet({ id, onClose, readOnly }: { id: string; onClose: () => void; readOnly: boolean }) {
  const summary = useRequirementsStore((s) => s.packs.find((p) => p.id === id))
  const [pack, setPack] = useState<RequirementsPackDetail | null>(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState("")
  const [busy, setBusy] = useState(false)

  // Re-read when the pack changes on the server (written, edited, started).
  useEffect(() => {
    let live = true
    requirementsApi.get(id).then((p) => live && setPack(p), (e) => toast.error((e as Error).message))
    return () => {
      live = false
    }
  }, [id, summary?.updatedAt])

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true)
    try {
      await fn()
      if (ok) toast.success(ok)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const ready = pack?.state === "ready"
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="gap-0 data-[side=right]:sm:max-w-[720px]">
        <SheetHeader className="border-b pr-14">
          <SheetTitle>{pack ? `${pack.id}: ${pack.title}` : id}</SheetTitle>
          <SheetDescription>{pack ? `${pack.file}${pack.goalId ? ` · goal ${pack.goalId}` : ""}` : "Loading…"}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {!pack ? null : pack.state === "writing" ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2Icon className="size-4 animate-spin" /> The business analyst is reading the request and the code…
            </p>
          ) : pack.state === "failed" ? (
            <p className="text-sm tone-danger tone-text">{pack.error}</p>
          ) : editing ? (
            <Textarea aria-label="Requirements (markdown)" value={draft} onChange={(e) => setDraft(e.target.value)} className="min-h-[60vh] font-mono text-xs" />
          ) : (
            <div className="prose-sm max-w-none">
              <Markdown text={pack.text} />
            </div>
          )}
        </div>
        {pack && !readOnly && (
          <div className="flex flex-wrap items-center gap-2 border-t px-5 py-3">
            {editing ? (
              <>
                <Button size="sm" disabled={busy} onClick={() => void act(async () => setPack(await requirementsApi.edit(pack.id, draft)), "Saved").then(() => setEditing(false))}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </>
            ) : (
              <>
                {ready && !pack.goalId && (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        const out = await requirementsApi.toGoal(pack.id)
                        toast.success(`Started ${out.goal.id}: the Planner plans from these requirements.`)
                        onClose()
                      })
                    }
                  >
                    <RocketIcon data-icon="inline-start" /> Start goal
                  </Button>
                )}
                {(ready || pack.state === "failed") && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || pack.state === "failed"}
                    onClick={() => {
                      setDraft(pack.text)
                      setEditing(true)
                    }}
                  >
                    <PencilIcon data-icon="inline-start" /> Edit
                  </Button>
                )}
                {pack.state !== "writing" && (
                  <Button size="sm" variant="ghost" className="ml-auto" disabled={busy} onClick={() => void act(() => requirementsApi.remove(pack.id), `${pack.id} deleted`).then(onClose)}>
                    <Trash2Icon data-icon="inline-start" /> Delete
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
