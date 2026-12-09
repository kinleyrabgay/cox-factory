"use client"

import { useState } from "react"
import { Dropdown } from "@/components/kit/dropdown"
import { Segmented } from "@/components/kit/segmented"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useBoardFields, useBoardRepos, useRepoMeta } from "../hooks/use-board-meta"
import { addExistingCard, createCard } from "../lib/edit-actions"
import type { FieldWrite } from "../lib/edit-api"
import { setGithub, useGithubStore } from "../lib/github-store"
import { AssigneePicker, LabelPicker, MilestonePicker } from "./card-pickers"
import { FieldInput } from "./field-input"

const Mode = { New: "new", Existing: "existing" } as const
type Mode = (typeof Mode)[keyof typeof Mode]
const Kind = { Draft: "draft", Issue: "issue" } as const
type Kind = (typeof Kind)[keyof typeof Kind]

const toggle = (list: string[], v: string, on: boolean) => (on ? [...list.filter((x) => x !== v), v] : list.filter((x) => x !== v))

/** "New card" (draft or issue) and "Add existing issue/PR by URL". */
export function NewCardDialog({ open, onOpenChange, defaultColumn }: { open: boolean; onOpenChange: (open: boolean) => void; defaultColumn?: string }) {
  const [mode, setMode] = useState<Mode>(Mode.New)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] gap-3 overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add to the board</DialogTitle>
          <DialogDescription>Create a card, or bring in an issue or pull request that already exists.</DialogDescription>
        </DialogHeader>
        <Segmented<Mode>
          size="sm"
          aria-label="Kind of add"
          value={mode}
          onChange={setMode}
          options={[
            { value: Mode.New, label: "New card" },
            { value: Mode.Existing, label: "Existing issue / PR" },
          ]}
        />
        {mode === Mode.New ? <NewForm defaultColumn={defaultColumn} onDone={() => onOpenChange(false)} /> : <ExistingForm defaultColumn={defaultColumn} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function ColumnSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const columns = useGithubStore((s) => s.project?.columns)
  return (
    <Dropdown<string>
      showSearch={false}
      selectedValue={value}
      placeholder="Column"
      datas={(columns ?? []).map((c) => ({ value: c.id, label: c.name }))}
      onSelect={(v) => onChange(v as string)}
      className="h-8 rounded-xl text-[13px]"
    />
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}

function NewForm({ defaultColumn, onDone }: { defaultColumn?: string; onDone: () => void }) {
  const firstColumn = useGithubStore((s) => s.project?.columns[0]?.id)
  const repos = useBoardRepos()
  const fields = useBoardFields()
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [kind, setKind] = useState<Kind>(Kind.Draft)
  const [repo, setRepo] = useState(repos[0] ?? "")
  const [column, setColumn] = useState(defaultColumn ?? firstColumn ?? "")
  const [assignees, setAssignees] = useState<string[]>([])
  const [labels, setLabels] = useState<string[]>([])
  const [milestone, setMilestone] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, FieldWrite>>({})
  const [saving, setSaving] = useState(false)

  const issue = kind === Kind.Issue
  const repoOk = /^[^/\s]+\/[^/\s]+$/.test(repo.trim())
  const { meta } = useRepoMeta(issue && repoOk ? repo.trim() : undefined)
  const canSave = title.trim().length > 0 && (!issue || repoOk) && !saving

  const save = async () => {
    setSaving(true)
    const written = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== ""))
    const item = await createCard({
      title: title.trim(),
      body: body.trim() || undefined,
      repo: issue ? repo.trim() : undefined,
      status: column || undefined,
      assignees: assignees.length ? assignees : undefined,
      labels: issue && labels.length ? labels : undefined,
      milestone: issue && milestone ? milestone : undefined,
      fields: Object.keys(written).length ? written : undefined,
    })
    setSaving(false)
    if (item) {
      setGithub({ openItemId: item.id })
      onDone()
    }
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (canSave) void save()
      }}
    >
      <Row label="Title">
        <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing?" aria-label="Title" className="h-8 rounded-xl text-[13px]" />
      </Row>
      <Row label="Description (markdown)">
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} aria-label="Description" className="max-h-56 min-h-24 rounded-xl text-[13px]" />
      </Row>
      <div className="grid gap-3 sm:grid-cols-2">
        <Row label="Type">
          <Segmented<Kind>
            size="sm"
            aria-label="Card type"
            value={kind}
            onChange={setKind}
            options={[
              { value: Kind.Draft, label: "Draft" },
              { value: Kind.Issue, label: "Issue in repo" },
            ]}
          />
        </Row>
        <Row label="Column">
          <ColumnSelect value={column} onChange={setColumn} />
        </Row>
      </div>
      {issue && (
        <Row label="Repository (owner/name)">
          <Input
            list="github-board-repos"
            value={repo}
            onChange={(e) => {
              setRepo(e.target.value)
              setLabels([])
              setMilestone(null)
            }}
            placeholder="acme/web"
            aria-label="Repository"
            className="h-8 rounded-xl font-mono text-[13px]"
          />
          <datalist id="github-board-repos">
            {repos.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </Row>
      )}
      <Row label="Assignees">
        <AssigneePicker repo={issue && repoOk ? repo.trim() : undefined} value={assignees} onToggle={(l, on) => setAssignees((a) => toggle(a, l, on))} />
      </Row>
      {issue && repoOk && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Row label="Labels">
            <LabelPicker repo={repo.trim()} value={labels} onToggle={(n, on) => setLabels((a) => toggle(a, n, on))} />
          </Row>
          <Row label="Milestone">
            <MilestonePicker repo={repo.trim()} value={milestone ?? undefined} onChange={setMilestone} />
          </Row>
        </div>
      )}
      {!issue && <p className="text-xs text-muted-foreground">Drafts live only on the board; they can&apos;t have labels or a milestone until converted to an issue.</p>}
      {issue && repoOk && !meta && <p className="text-xs text-muted-foreground">Loading the repo&apos;s labels and milestones…</p>}
      {fields.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map((f) => (
            <Row key={f.id} label={f.name}>
              <FieldInput field={f} value={values[f.id] === undefined || values[f.id] === null ? "" : String(values[f.id])} onCommit={(v) => setValues((s) => ({ ...s, [f.id]: v }))} />
            </Row>
          ))}
        </div>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!canSave}>
          {saving ? "Creating…" : "Create card"}
        </Button>
      </DialogFooter>
    </form>
  )
}

function ExistingForm({ defaultColumn, onDone }: { defaultColumn?: string; onDone: () => void }) {
  const firstColumn = useGithubStore((s) => s.project?.columns[0]?.id)
  const [url, setUrl] = useState("")
  const [column, setColumn] = useState(defaultColumn ?? firstColumn ?? "")
  const [saving, setSaving] = useState(false)
  const ok = /^https:\/\/github\.com\/[^/]+\/[^/]+\/(issues|pull)\/\d+/.test(url.trim())
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!ok || saving) return
        setSaving(true)
        const item = await addExistingCard(url.trim(), column || undefined)
        setSaving(false)
        if (item) {
          setGithub({ openItemId: item.id })
          onDone()
        }
      }}
    >
      <Row label="Issue or pull request URL">
        <Input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/acme/web/issues/123" aria-label="Issue or pull request URL" className="h-8 rounded-xl text-[13px]" />
      </Row>
      <Row label="Column">
        <ColumnSelect value={column} onChange={setColumn} />
      </Row>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ok || saving}>
          {saving ? "Adding…" : "Add to board"}
        </Button>
      </DialogFooter>
    </form>
  )
}
