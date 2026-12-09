"use client"

import { useState } from "react"
import type { GithubField, GithubFieldValue } from "@shared"
import { DatePicker } from "@/components/kit/date-picker"
import { Dropdown } from "@/components/kit/dropdown"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { CompactDate } from "./compact-date"
import type { FieldWrite } from "../lib/edit-api"

const NONE = "__none__"

/** A select / input that reads as plain text until hovered or focused. */
export const QUIET =
  "-mx-2 h-8 w-[calc(100%+1rem)] rounded-md border-transparent bg-transparent px-2 shadow-none hover:bg-accent focus-visible:bg-background dark:border-transparent dark:bg-transparent dark:hover:bg-accent"

/** The text a select / iteration stores for this value: its option name or iteration title. */
export function fieldChoices(field: GithubField): { value: string; label: string }[] {
  if (field.type === "SINGLE_SELECT") return (field.options ?? []).map((o) => ({ value: o.name, label: o.name }))
  if (field.type === "ITERATION") return (field.iterations ?? []).map((i) => ({ value: i.title, label: i.title }))
  return []
}

/** Current value as the editor shows it (select: name; others: text). */
export function fieldDisplay(value: GithubFieldValue | undefined): string {
  if (!value) return ""
  return value.display ?? value.text ?? value.date ?? (value.number !== undefined ? String(value.number) : "")
}

interface Props {
  field: GithubField
  /** Current display value ("" = empty). */
  value: string
  /** Commit a new value; null clears the field. */
  onCommit: (value: FieldWrite) => void
  disabled?: boolean
  /** Borderless inline look for the inspector's property grid. */
  quiet?: boolean
}

/** One board field editor: select / iteration pick, number, date or text input. Text-like inputs commit on blur or Enter. */
export function FieldInput({ field, value, onCommit, disabled, quiet }: Props) {
  const [draft, setDraft] = useState(value)
  const [seen, setSeen] = useState(value)
  if (seen !== value) {
    setSeen(value)
    setDraft(value)
  }

  if (field.type === "SINGLE_SELECT" || field.type === "ITERATION") {
    return (
      <Dropdown<string>
        hint={`Find ${field.name.toLowerCase()}`}
        placeholder="Not set"
        disabled={disabled}
        selectedValue={value || NONE}
        datas={[{ value: NONE, label: "Not set" }, ...fieldChoices(field)]}
        onSelect={(v) => onCommit(v === NONE ? null : (v as string))}
        className={cn("h-8 rounded-xl text-[13px]", quiet && QUIET)}
      />
    )
  }

  const commit = () => {
    const v = draft.trim()
    if (v === value) return
    if (!v) return onCommit(null)
    if (field.type === "NUMBER") {
      const n = Number(v)
      if (Number.isNaN(n)) return setDraft(value)
      return onCommit(n)
    }
    onCommit(v)
  }
  if (field.type === "DATE") {
    return quiet ? (
      <CompactDate value={value || null} disabled={disabled} onChange={onCommit} label={field.name} />
    ) : (
      <DatePicker value={value || null} disabled={disabled} onChange={(d) => onCommit(d)} placeholder={`Set ${field.name}`} className="text-[13px]" />
    )
  }
  return (
    <div className="flex items-center gap-1">
      <Input
        type={field.type === "NUMBER" ? "number" : "text"}
        value={draft}
        disabled={disabled}
        aria-label={field.name}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur()
          if (e.key === "Escape") setDraft(value)
        }}
        className={cn("h-8 rounded-xl text-[13px]", quiet && QUIET)}
      />
    </div>
  )
}
