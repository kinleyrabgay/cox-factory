"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import {
  ClipboardListIcon,
  ListChecksIcon,
  Loader2Icon,
  PencilIcon,
  RocketIcon,
  RotateCcwIcon,
  SendIcon,
  SparklesIcon,
  Trash2Icon,
} from "lucide-react"
import type { RequirementsPack, RequirementsPackDetail } from "@shared"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { Markdown } from "@/components/shared/markdown"
import { cn } from "@/lib/utils"
import { useAppStore } from "@/lib/store/app-store"
import {
  requirementsApi,
  useRequirementsStore,
} from "../lib/requirements-store"

const SHOWN = 5

/**
 * Business-analyst mode: the analyst turns an idea into a requirements pack (problem, users, flows,
 * user stories, rules, open questions). Nothing is built until you start a goal from it.
 * The same packs as `cox ba`; they live in `.cox/requirements/` and are shared through git.
 */
/** `title` / `subtitle`: the BA UI's wording ("Stories"); the dev Inbox keeps "Requirements". */
export function RequirementsPanel({
  title = "Requirements",
  subtitle = "Business analyst · builds nothing until you start a goal",
}: { title?: string; subtitle?: string } = {}) {
  const bots = useAppStore((s) => s.bots)
  const hasAnalyst = bots.some((b) =>
    ["analyst", "ba", "business-analyst", "business analyst"].includes(
      b.role.toLowerCase()
    )
  )
  const packs = useRequirementsStore((s) => s.packs)
  const loaded = useRequirementsStore((s) => s.loaded)
  const load = useRequirementsStore((s) => s.load)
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
        <h2
          id="ba-title"
          className="flex shrink-0 items-center gap-2 text-sm font-semibold"
        >
          <ClipboardListIcon
            className="size-4 text-muted-foreground"
            aria-hidden
          />{" "}
          {title}
        </h2>
        <span className="text-xs text-muted-foreground">{subtitle}</span>
      </div>

      {hasAnalyst && (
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
              {busy ? (
                <Loader2Icon
                  data-icon="inline-start"
                  className="animate-spin"
                />
              ) : (
                <SparklesIcon data-icon="inline-start" />
              )}{" "}
              Write requirements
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
        <Button
          size="sm"
          variant="ghost"
          className="h-7 text-xs"
          onClick={() => setAll(!all)}
        >
          {all ? "Show fewer" : `Show all ${packs.length}`}
        </Button>
      )}
      {open && <PackSheet key={open} id={open} onClose={() => setOpen(null)} />}
    </section>
  )
}

const STATE: Record<RequirementsPack["state"], { label: string; cls: string }> =
  {
    writing: { label: "Writing…", cls: "text-brand-ink" },
    reviewing: { label: "In review…", cls: "text-brand-ink" },
    revising: { label: "Revising…", cls: "text-brand-ink" },
    ready: { label: "Ready", cls: "text-muted-foreground" },
    failed: { label: "Failed", cls: "tone-danger tone-text" },
  }

const BUSY = new Set<RequirementsPack["state"]>([
  "writing",
  "reviewing",
  "revising",
])
const BUSY_TEXT: Partial<Record<RequirementsPack["state"], string>> = {
  writing: "The business analyst is reading the request…",
  reviewing: "The Story Reviewer is checking the stories…",
  revising: "The business analyst is fixing what the reviewer found…",
}

/** The Story Reviewer's last report, folded. */
function ReviewReport({
  review,
}: {
  review: NonNullable<RequirementsPack["review"]>
}) {
  return (
    <details className="mb-4 rounded-lg border bg-surface px-3 py-2 text-sm">
      <summary className="cursor-pointer select-none">
        Story review, round {review.round}:{" "}
        <span
          className={
            review.verdict === "ready"
              ? "tone-text tone-success"
              : "tone-text tone-warning"
          }
        >
          {review.verdict}
        </span>
      </summary>
      <pre className="mt-2 font-mono text-xs whitespace-pre-wrap text-muted-foreground">
        {review.report}
      </pre>
    </details>
  )
}

/** While a pack is written or reviewed: which bot is on it, what it is doing right now, for how long. */
function LiveProgress({
  pack,
  onWatch,
}: {
  pack: RequirementsPack
  onWatch: () => void
}) {
  const reviewing = pack.state === "reviewing"
  const botId = reviewing ? "story-reviewer" : pack.botId
  const bot = useAppStore((s) => s.bots.find((b) => b.id === botId))
  const activity = useAppStore((s) => s.statuses[botId]?.activity)
  const select = useAppStore((s) => s.select)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const secs = Math.max(
    0,
    Math.round((now - Date.parse(pack.updatedAt)) / 1000)
  )
  const elapsed =
    secs < 60
      ? `${secs}s`
      : `${Math.floor(secs / 60)}m ${String(secs % 60).padStart(2, "0")}s`
  const watch = () => {
    onWatch()
    // In the BA UI the bot's chat is a page; in the dev UI it opens in the side panel.
    if (location.hash.startsWith("#/ba"))
      location.hash = `#/ba/chat/${encodeURIComponent(botId)}`
    else select(botId)
  }
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3 rounded-xl border bg-surface p-3">
        <Loader2Icon className="mt-0.5 size-4 shrink-0 animate-spin text-brand" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm">{BUSY_TEXT[pack.state]}</p>
          <p className="truncate text-xs text-muted-foreground">
            {bot?.name ?? botId} · {activity ?? "thinking"} · {elapsed}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={watch}>
          Watch live
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Writing a pack usually takes a few minutes: the analyst reads the
        request, the product notes and the code, then the Story Reviewer checks
        every story.
      </p>
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none">The request</summary>
        <p className="mt-1 whitespace-pre-wrap">{pack.idea}</p>
      </details>
    </div>
  )
}

function PackRow({
  pack: p,
  onOpen,
}: {
  pack: RequirementsPack
  onOpen: () => void
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 px-3 py-2 text-left outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {p.id}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm">{p.title}</span>
        {p.goalId && (
          <span className="shrink-0 text-xs text-muted-foreground">
            → {p.goalId}
          </span>
        )}
        <span
          className={cn(
            "flex shrink-0 items-center gap-1 text-xs",
            STATE[p.state].cls
          )}
        >
          {BUSY.has(p.state) && (
            <Loader2Icon className="size-3 animate-spin" aria-hidden />
          )}
          {STATE[p.state].label}
          {p.state === "ready" && p.review && (
            <span
              className={
                p.review.verdict === "ready"
                  ? "tone-text tone-success"
                  : "tone-text tone-warning"
              }
            >
              · {p.review.verdict}
            </span>
          )}
          {p.published?.length ? (
            <span>· {p.published.length} on board</span>
          ) : null}
        </span>
      </button>
    </li>
  )
}

function PackSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const summary = useRequirementsStore((s) => s.packs.find((p) => p.id === id))
  const [pack, setPack] = useState<RequirementsPackDetail | null>(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState("")
  const [busy, setBusy] = useState(false)

  // Re-read when the pack changes on the server (written, edited, started).
  useEffect(() => {
    let live = true
    requirementsApi.get(id).then(
      (p) => live && setPack(p),
      (e) => toast.error((e as Error).message)
    )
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
  // Business analysis has no dev team to start a goal; its stories go to the board instead.
  const ba = useAppStore((s) => s.info?.config.mode === "ba")
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="right"
        className="gap-0 data-[side=right]:sm:max-w-[720px]"
      >
        <SheetHeader className="border-b pr-14">
          <SheetTitle>{pack ? `${pack.id}: ${pack.title}` : id}</SheetTitle>
          <SheetDescription>
            {pack
              ? `${pack.file}${pack.goalId ? ` · goal ${pack.goalId}` : ""}`
              : "Loading…"}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {pack?.review && pack.state === "ready" && !editing && (
            <ReviewReport review={pack.review} />
          )}
          {!pack ? null : BUSY.has(pack.state) ? (
            <LiveProgress pack={pack} onWatch={onClose} />
          ) : pack.state === "failed" ? (
            <div className="space-y-3">
              <p className="text-sm tone-text tone-danger">{pack.error}</p>
              {
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void act(
                      () => requirementsApi.retry(pack.id),
                      `${pack.id}: writing again`
                    )
                  }
                >
                  <RotateCcwIcon data-icon="inline-start" /> Run again
                </Button>
              }
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none">
                  The request
                </summary>
                <p className="mt-1 whitespace-pre-wrap">{pack.idea}</p>
              </details>
            </div>
          ) : editing ? (
            <Textarea
              aria-label="Requirements (markdown)"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="min-h-[60vh] font-mono text-xs"
            />
          ) : (
            <div className="prose-sm max-w-none">
              <Markdown text={pack.text} />
            </div>
          )}
        </div>
        {pack && (
          <div className="flex flex-wrap items-center gap-2 border-t px-5 py-3">
            {editing ? (
              <>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void act(
                      async () =>
                        setPack(await requirementsApi.edit(pack.id, draft)),
                      "Saved"
                    ).then(() => setEditing(false))
                  }
                >
                  Save
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <>
                {ready && ba && (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        const out = await requirementsApi.publish(pack.id)
                        const bad = out.results.filter((r) => !r.ok)
                        if (bad.length)
                          bad.forEach((r) =>
                            toast.error(`${r.story}: ${r.error}`)
                          )
                        const good = out.results.filter((r) => r.ok)
                        if (good.length)
                          toast.success(
                            `On the board: ${good.map((r) => `${r.story} → ${r.ref}${r.updated ? " (updated)" : ""}`).join(", ")}`
                          )
                      })
                    }
                  >
                    <SendIcon data-icon="inline-start" />{" "}
                    {pack.published?.length
                      ? "Update on board"
                      : "Publish to board"}
                  </Button>
                )}
                {ready && ba && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void act(
                        async () =>
                          setPack(await requirementsApi.review(pack.id)),
                        "Reviewed"
                      )
                    }
                  >
                    <ListChecksIcon data-icon="inline-start" /> Review again
                  </Button>
                )}
                {ready && !pack.goalId && !ba && (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        const out = await requirementsApi.toGoal(pack.id)
                        toast.success(
                          `Started ${out.goal.id}: the Planner plans from these requirements.`
                        )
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
                {!BUSY.has(pack.state) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto"
                    disabled={busy}
                    onClick={() =>
                      void act(
                        () => requirementsApi.remove(pack.id),
                        `${pack.id} deleted`
                      ).then(onClose)
                    }
                  >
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
