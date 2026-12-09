"use client"

/* eslint-disable @next/next/no-img-element -- static export: avatars are remote GitHub images */
import { useMemo } from "react"
import type { GithubLabel, GithubUser } from "@shared"
import { Dropdown } from "@/components/kit/dropdown"
import { useBoardUsers, useRepoMeta } from "../hooks/use-board-meta"
import { LabelPill } from "./label-pill"
import { MultiPicker } from "./multi-picker"

const NONE = "__none__"

/** Assignees: the repo's assignable users, or the people seen on the board for a draft. */
export function AssigneePicker({ repo, value, known, onToggle, className }: { repo?: string; value: string[]; known?: GithubUser[]; onToggle: (login: string, on: boolean) => void; className?: string }) {
  const { meta, error } = useRepoMeta(repo)
  const boardUsers = useBoardUsers()
  const users = useMemo(() => {
    const by = new Map<string, GithubUser>()
    for (const u of repo ? (meta?.assignees ?? []) : boardUsers) by.set(u.login, u)
    for (const u of known ?? []) by.set(u.login, u)
    return [...by.values()].sort((a, b) => a.login.localeCompare(b.login))
  }, [repo, meta, boardUsers, known])
  return (
    <>
      <MultiPicker
        hint="Find a person"
        className={className}
        selected={value}
        onToggle={onToggle}
        items={users.map((u) => ({
          value: u.login,
          label: u.login,
          node: (
            <>
              <img src={u.avatarUrl} alt="" className="size-5 rounded-full bg-muted" /> {u.login}
            </>
          ),
        }))}
      >
        {value.length ? (
          <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            {value.map((login) => {
              const u = users.find((x) => x.login === login)
              return (
                <span key={login} className="flex min-w-0 items-center gap-1.5">
                  {u && <img src={u.avatarUrl} alt="" className="size-4 shrink-0 rounded-full bg-muted" />}
                  <span className="truncate">{login}</span>
                </span>
              )
            })}
          </span>
        ) : (
          <span className="text-muted-foreground">Add assignees</span>
        )}
      </MultiPicker>
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </>
  )
}

/** Labels of the repo; typing a new name offers to create it (GitHub makes it on save). */
export function LabelPicker({
  repo,
  value,
  known,
  onToggle,
  className,
}: {
  className?: string
  repo: string
  value: string[]
  /** Labels already on the card (shown even before the repo's list loads). */
  known?: GithubLabel[]
  onToggle: (name: string, on: boolean) => void
}) {
  const { meta, error } = useRepoMeta(repo)
  const all = useMemo(() => {
    const by = new Map<string, GithubLabel>()
    for (const l of meta?.labels ?? []) by.set(l.name, l)
    for (const l of known ?? []) if (!by.has(l.name)) by.set(l.name, l)
    for (const n of value) if (!by.has(n)) by.set(n, { name: n, color: "" })
    return [...by.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [meta, known, value])
  return (
    <>
      <MultiPicker
        hint="Find or create a label"
        className={className}
        selected={value}
        onToggle={onToggle}
        onCreate={(name) => onToggle(name, true)}
        items={all.map((l) => ({ value: l.name, label: l.name, node: <LabelPill label={l} className="border-0 bg-transparent px-0" /> }))}
      >
        {value.length ? (
          <span className="flex flex-wrap gap-1">
            {value.map((n) => (
              <LabelPill key={n} label={all.find((l) => l.name === n) ?? { name: n, color: "" }} />
            ))}
          </span>
        ) : (
          <span className="text-muted-foreground">Add labels</span>
        )}
      </MultiPicker>
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </>
  )
}

/** Open milestones of the repo, with "None". */
export function MilestonePicker({ repo, value, onChange, className }: { repo: string; value?: string; onChange: (title: string | null) => void; className?: string }) {
  const { meta } = useRepoMeta(repo)
  const titles = [...(meta?.milestones.map((m) => m.title) ?? [])]
  if (value && !titles.includes(value)) titles.push(value)
  return (
    <Dropdown<string>
      hint="Find a milestone"
      placeholder="No milestone"
      selectedValue={value ?? NONE}
      datas={[{ value: NONE, label: "No milestone" }, ...titles.map((t) => ({ value: t, label: t }))]}
      onSelect={(v) => onChange(v === NONE ? null : (v as string))}
      className={className ?? "h-8 rounded-xl text-[13px]"}
    />
  )
}
