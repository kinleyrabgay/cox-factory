"use client"

import type { GithubField, GithubItem } from "@shared"
import { timeAgo } from "@/lib/time"
import { Dropdown } from "@/components/kit/dropdown"
import { useBoardFields } from "../hooks/use-board-meta"
import { editItem } from "../lib/edit-actions"
import { useGithubStore } from "../lib/github-store"
import { AssigneePicker, LabelPicker, MilestonePicker } from "./card-pickers"
import { FieldInput, fieldDisplay, QUIET } from "./field-input"

/** One property: a muted label column and its value, 32px high where it fits. */
export function PropRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-8 grid-cols-[120px_minmax(0,1fr)] items-center gap-x-3 py-0.5">
      <dt className="truncate text-xs text-muted-foreground" title={label}>
        {label}
      </dt>
      <dd className="min-w-0 text-[13px]">{children}</dd>
    </div>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      <dl>{children}</dl>
    </section>
  )
}

/** Every editable property of a card, in groups: status & planning, dates, people & labels. Each change saves at once. */
export function EditableProperties({ item }: { item: GithubItem }) {
  const columns = useGithubStore((s) => s.project?.columns)
  const fields = useBoardFields()
  const draft = item.type === "DraftIssue"
  const labelNames = item.labels.map((l) => l.name)
  const planning = fields.filter((f) => f.type !== "DATE")
  const dates = fields.filter((f) => f.type === "DATE")
  const field = (f: GithubField) => (
    <PropRow key={f.id} label={f.name}>
      <FieldInput quiet field={f} value={fieldDisplay(item.fields?.[f.id])} onCommit={(v) => void editItem(item.id, { fields: { [f.id]: v } })} />
    </PropRow>
  )

  return (
    <div className="space-y-4">
      <Group title="Status & planning">
        <PropRow label="Status">
          <Dropdown<string>
            showSearch={false}
            placeholder="No status"
            selectedValue={item.statusId ?? undefined}
            datas={(columns ?? []).map((c) => ({ value: c.id, label: c.name }))}
            onSelect={(v) => void editItem(item.id, { status: v as string })}
            className={QUIET}
          />
        </PropRow>
        {planning.map(field)}
      </Group>

      {dates.length > 0 && <Group title="Dates">{dates.map(field)}</Group>}

      <Group title="People & labels">
        <PropRow label="Assignees">
          <AssigneePicker
            className="-mx-2 w-[calc(100%+1rem)] border-transparent hover:border-border"
            repo={item.repo}
            value={item.assignees.map((a) => a.login)}
            known={item.assignees}
            onToggle={(login, on) => void editItem(item.id, on ? { addAssignees: [login] } : { removeAssignees: [login] })}
          />
        </PropRow>
        {!draft && item.repo && (
          <>
            <PropRow label="Labels">
              <LabelPicker
                className="-mx-2 w-[calc(100%+1rem)] border-transparent hover:border-border"
                repo={item.repo}
                value={labelNames}
                known={item.labels}
                onToggle={(name, on) => void editItem(item.id, on ? { addLabels: [name] } : { removeLabels: [name] })}
              />
            </PropRow>
            <PropRow label="Milestone">
              <MilestonePicker className={QUIET} repo={item.repo} value={item.milestone} onChange={(m) => void editItem(item.id, { milestone: m })} />
            </PropRow>
          </>
        )}
      </Group>

      <p className="text-xs text-muted-foreground">
        {item.repo ? <span title={item.repo}>{item.repo}</span> : "Draft (no repository)"} · updated{" "}
        <span title={new Date(item.updatedAt).toLocaleString()}>{timeAgo(Date.parse(item.updatedAt))}</span>
      </p>
    </div>
  )
}
