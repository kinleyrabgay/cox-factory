"use client"

import { useMemo, useState } from "react"
import { toast } from "sonner"
import { Loader2Icon, RefreshCwIcon } from "lucide-react"
import { BoardSkeleton } from "../ba-skeletons"
import type { AsanaTask } from "@shared"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { asanaApi, useAsanaStore } from "@/features/ba/lib/asana-api"
import { AsanaColumn } from "./asana-column"
import { NewTaskDialog } from "./new-task-dialog"

const NO_SECTION = "__none"
const NO_TASKS: AsanaTask[] = []

export function AsanaBoard({
  openGid,
  onOpen,
}: {
  openGid: string | null
  onOpen: (gid: string | null) => void
}) {
  const projects = useAsanaStore((s) => s.projects)
  const active = useAsanaStore((s) => s.active)
  const tasks = useAsanaStore((s) => s.tasks)
  const loading = useAsanaStore((s) => s.loading)
  const error = useAsanaStore((s) => s.error)
  const showCompleted = useAsanaStore((s) => s.showCompleted)
  const [adding, setAdding] = useState<string | null>(null)
  const project = projects.find((p) => p.gid === active)

  const bySection = useMemo(() => {
    const m = new Map<string, AsanaTask[]>()
    for (const t of tasks) {
      const k = t.section?.gid ?? NO_SECTION
      m.set(k, [...(m.get(k) ?? NO_TASKS), t])
    }
    return m
  }, [tasks])

  const move = async (gid: string, sectionGid: string) => {
    const store = useAsanaStore.getState()
    const task = store.tasks.find((t) => t.gid === gid)
    const section = project?.sections.find((s) => s.gid === sectionGid)
    if (!task || !section || task.section?.gid === sectionGid) return
    store.patch({ ...task, section })
    try {
      store.patch(
        await asanaApi.update(gid, {
          section: sectionGid,
          project: active ?? undefined,
        })
      )
    } catch (e) {
      useAsanaStore.getState().patch(task)
      toast.error("Couldn't move the task", {
        description: (e as Error).message,
      })
    }
  }

  const orphans = bySection.get(NO_SECTION) ?? NO_TASKS
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b px-4 py-2 text-[13px]">
        {projects.length > 1 ? (
          <Select
            value={active ?? undefined}
            onValueChange={(v) => void useAsanaStore.getState().setActive(v)}
          >
            <SelectTrigger size="sm" className="min-w-40 text-[13px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {projects.map((p) => (
                <SelectItem key={p.gid} value={p.gid}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="font-semibold">{project?.name ?? "Asana"}</span>
        )}
        <span className="text-muted-foreground tabular-nums">
          {tasks.length} tasks
        </span>
        <div className="ml-auto flex items-center gap-3">
          <Label className="flex items-center gap-1.5 text-xs font-normal">
            <Checkbox
              checked={showCompleted}
              onCheckedChange={(v) =>
                void useAsanaStore.getState().setShowCompleted(v === true)
              }
            />{" "}
            Show completed
          </Label>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Refresh"
            disabled={loading}
            onClick={() => void useAsanaStore.getState().refresh(true)}
          >
            {loading ? (
              <Loader2Icon className="animate-spin" />
            ) : (
              <RefreshCwIcon />
            )}
          </Button>
        </div>
      </div>
      {(error || project?.error) && (
        <p
          role="alert"
          className="border-b bg-danger/5 px-4 py-2 text-xs text-danger-ink"
        >
          {error ?? project?.error}
        </p>
      )}
      {loading && tasks.length === 0 ? (
        <BoardSkeleton columns={Math.max(3, project?.sections.length ?? 4)} />
      ) : (
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto p-3">
          {project?.sections.map((s) => (
            <AsanaColumn
              key={s.gid}
              name={s.name}
              tasks={bySection.get(s.gid) ?? NO_TASKS}
              openGid={openGid}
              onOpen={onOpen}
              onAdd={() => setAdding(s.name)}
              onDropTask={(gid) => void move(gid, s.gid)}
            />
          ))}
          {orphans.length > 0 && (
            <AsanaColumn
              name="No section"
              tasks={orphans}
              openGid={openGid}
              onOpen={onOpen}
              onAdd={() => setAdding("")}
              onDropTask={() => {}}
            />
          )}
          {project &&
            project.sections.length === 0 &&
            orphans.length === 0 &&
            !loading && (
              <p className="m-auto text-[13px] text-muted-foreground">
                This project has no sections or tasks yet.
              </p>
            )}
        </div>
      )}
      {active && (
        <NewTaskDialog
          project={active}
          section={adding}
          onClose={() => setAdding(null)}
        />
      )}
    </div>
  )
}
