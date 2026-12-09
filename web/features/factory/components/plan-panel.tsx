"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { FileTextIcon, FolderOpenIcon, PencilIcon, SaveIcon } from "lucide-react"
import type { Goal, PlanFileName, PlanFolder } from "@shared"
import { factoryApi } from "@/lib/api/factory-endpoints"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Callout } from "@/components/kit/callout"
import { Segmented } from "@/components/kit/segmented"
import { EmptyState, ErrorState, LoadingState } from "@/components/kit/state-view"
import { Markdown } from "@/components/shared/markdown"
import { BlueprintStrip } from "./blueprint-strip"

const FILES: { value: PlanFileName; label: string }[] = [
  { value: "brief.md", label: "Brief" },
  { value: "plan.md", label: "Plan" },
  { value: "decisions.md", label: "Decisions" },
  { value: "review.md", label: "Review" },
]

/**
 * A goal's Plan tab: the committed `.plans/<goal>/` folder. The person can edit plan.md here;
 * their edits win, and the team applies them before its next step.
 */
export function PlanPanel({ goal }: { goal: Goal }) {
  const [folder, setFolder] = useState<PlanFolder | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [file, setFile] = useState<PlanFileName>("plan.md")
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const loaded = useRef(false)

  const load = useCallback(
    () =>
      factoryApi
        .plan(goal.id)
        .then((f) => {
          loaded.current = true
          setFolder(f)
          setError(null)
        })
        .catch((e: Error) => {
          if (loaded.current) toast.error("Couldn't refresh the plan", { description: e.message })
          else setError(e.message)
        }),
    [goal.id]
  )

  // The team writes the folder as it works: reload when the goal moves on.
  useEffect(() => {
    void load()
  }, [load, goal.status, goal.round, goal.updatedAt])

  const save = async () => {
    if (draft === null) return
    setSaving(true)
    try {
      setFolder(await factoryApi.savePlan(goal.id, draft))
      setDraft(null)
      toast.success("Plan saved", { description: "Your edits win. The team applies them before its next step." })
    } catch (e) {
      toast.error("Couldn't save the plan", { description: (e as Error).message })
    } finally {
      setSaving(false)
    }
  }

  if (error) return <ErrorState error={error} onRetry={() => void load()} />
  if (!folder) return <LoadingState label="Loading the plan folder…" />

  const text = folder.files[file]
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <BlueprintStrip />
      {!folder.exists ? (
        <EmptyState
          icon={FolderOpenIcon}
          title="No plan folder yet"
          description="When the planner finishes, the brief, plan, decisions and review are written to .plans/ in the goal's folder and committed with its pull request."
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented<PlanFileName> aria-label="Plan files" size="sm" value={file} onChange={(v) => { setFile(v); setDraft(null) }} options={FILES} />
            <code className="min-w-0 truncate text-xs text-muted-foreground" title={folder.abs}>
              {folder.path}/{file}
            </code>
            <div className="ml-auto flex gap-2">
              {file === "plan.md" && draft === null && (
                <Button size="sm" variant="outline" onClick={() => setDraft(text ?? "")}>
                  <PencilIcon /> Edit plan
                </Button>
              )}
              {draft !== null && (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setDraft(null)} disabled={saving}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={() => void save()} disabled={saving || draft === text}>
                    <SaveIcon /> {saving ? "Saving…" : "Save"}
                  </Button>
                </>
              )}
            </div>
          </div>

          {folder.edited && (
            <Callout tone="brand" icon={PencilIcon} title="You edited the plan">
              The team applies your edits before its next step and logs them in decisions.md.
              <ul className="mt-1.5 space-y-0.5 font-mono text-xs">
                {folder.edited.added.slice(0, 6).map((l, i) => (
                  <li key={`a${i}`} className="text-success-ink">+ {l}</li>
                ))}
                {folder.edited.removed.slice(0, 6).map((l, i) => (
                  <li key={`r${i}`} className="text-danger-ink">− {l}</li>
                ))}
              </ul>
            </Callout>
          )}

          {draft !== null ? (
            <Textarea
              aria-label="plan.md"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="min-h-[28rem] font-mono text-xs leading-relaxed"
              autoFocus
            />
          ) : text ? (
            <article className="rounded-xl border bg-surface px-5 py-4">
              <Markdown text={text} />
            </article>
          ) : (
            <EmptyState compact icon={FileTextIcon} title={`No ${file} yet`} description={file === "review.md" ? "QA, security and the final review (spec, quality, intent) are recorded here." : undefined} />
          )}

          {folder.evidence.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Evidence: {folder.evidence.slice(0, 8).join(", ")}
              {folder.evidence.length > 8 && ` and ${folder.evidence.length - 8} more`}
            </p>
          )}
        </>
      )}
    </div>
  )
}
