"use client"

import type { GithubItem } from "@shared"
import { timeAgo } from "@/lib/time"
import { Dropdown } from "@/components/kit/dropdown"
import { useBoardFields } from "../hooks/use-board-meta"
import { editItem } from "../lib/edit-actions"
import { useGithubStore } from "../lib/github-store"
import { AssigneePicker, LabelPicker, MilestonePicker } from "./card-pickers"
import { FieldInput, fieldDisplay } from "./field-input"
import { InspectorTitleRow } from "./inspector-title-row"

/** One property: a fixed label column and its value, one line high where it fits. */
export function PropRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-9 items-center gap-3 py-1.5">
      <dt className="w-24 shrink-0 text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 text-[13px]">{children}</dd>
    </div>
  )
}

/** Every editable property of a card: title, column, board fields, assignees, labels, milestone. Each change saves at once. */
export function EditableProperties({ item }: { item: GithubItem }) {
  const columns = useGithubStore((s) => s.project?.columns)
  const fields = useBoardFields()
  const draft = item.type === "DraftIssue"
  const labelNames = item.labels.map((l) => l.name)

  return (
    <dl className="divide-y rounded-xl border bg-sunken/40 px-3">
      <InspectorTitleRow item={item} />
      <PropRow label="Status">
        <Dropdown<string>
          showSearch={false}
          placeholder="No status"
          selectedValue={item.statusId ?? undefined}
          datas={(columns ?? []).map((c) => ({ value: c.id, label: c.name }))}
          onSelect={(v) => void editItem(item.id, { status: v as string })}
          className="h-8 rounded-xl text-[13px]"
        />
      </PropRow>
      {fields.map((f) => (
        <PropRow key={f.id} label={f.name}>
          <FieldInput field={f} value={fieldDisplay(item.fields?.[f.id])} onCommit={(v) => void editItem(item.id, { fields: { [f.id]: v } })} />
        </PropRow>
      ))}
      <PropRow label="Assignees">
        <AssigneePicker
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
              repo={item.repo}
              value={labelNames}
              known={item.labels}
              onToggle={(name, on) => void editItem(item.id, on ? { addLabels: [name] } : { removeLabels: [name] })}
            />
          </PropRow>
          <PropRow label="Milestone">
            <MilestonePicker repo={item.repo} value={item.milestone} onChange={(m) => void editItem(item.id, { milestone: m })} />
          </PropRow>
        </>
      )}
      <PropRow label="Repository">
        {item.repo ? (
          <span className="font-mono text-xs" title={item.repo}>
            {item.repo.split("/").pop()}
          </span>
        ) : (
          "Draft (no repository)"
        )}
      </PropRow>
      <PropRow label="Updated">
        <span title={new Date(item.updatedAt).toLocaleString()}>{timeAgo(Date.parse(item.updatedAt))}</span>
      </PropRow>
    </dl>
  )
}
