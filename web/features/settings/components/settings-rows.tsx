"use client"

import { useState } from "react"
import { ChevronRightIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"

/**
 * Compact Settings: a section is a short card of rows (label on the left, the current value on the
 * right). Anything that needs more than one control lives in a sheet opened from its row, so every
 * section fits on about one screen.
 */
export function SettingsRows({ title, className, children }: { title?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-2", className)}>
      {title && <h3 className="px-1 text-xs font-medium text-muted-foreground">{title}</h3>}
      <div className="divide-y overflow-hidden rounded-xl border bg-card">{children}</div>
    </div>
  )
}

interface RowProps {
  label: React.ReactNode
  hint?: React.ReactNode
  /** Leading icon tile, for rows that stand for a service. */
  icon?: React.ReactNode
  /** The current value: text, a badge, or an inline control (switch, select). */
  value?: React.ReactNode
  /** Opens a sheet with the full form. The whole row becomes the button. */
  sheet?: { title: string; description?: React.ReactNode; content: React.ReactNode; wide?: boolean }
  /** Open the sheet from outside (a deep link). */
  defaultOpen?: boolean
  /** Keep `value` interactive (a switch) and open the sheet from a trailing options button instead of the whole row. */
  inline?: boolean
  /** id of the control in `value`, so clicking the label focuses it. */
  htmlFor?: string
}

/** One row. With `sheet`, clicking anywhere opens the detail sheet; otherwise `value` is interactive. */
export function SettingsRow({ label, hint, icon, value, sheet, defaultOpen = false, inline = false, htmlFor }: RowProps) {
  const [open, setOpen] = useState(defaultOpen)
  const body = (
    <>
      {icon && <span className="grid size-8 shrink-0 place-items-center rounded-lg border bg-surface">{icon}</span>}
      <span className="min-w-0 flex-1">
        {htmlFor && (!sheet || inline) ? (
          <label htmlFor={htmlFor} className="block text-sm font-medium">
            {label}
          </label>
        ) : (
          <span className="block text-sm font-medium">{label}</span>
        )}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      {value !== undefined && <span className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">{value}</span>}
      {sheet && !inline && <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
    </>
  )

  if (!sheet) return <div className="flex min-h-13 items-center gap-3 px-4 py-2.5">{body}</div>

  if (inline)
    return (
      <div className="flex min-h-13 items-center gap-3 px-4 py-2.5">
        {body}
        <Button variant="ghost" size="icon-sm" className="-mr-2 text-muted-foreground" onClick={() => setOpen(true)} aria-label={`${sheet.title} options`} title="Options">
          <ChevronRightIcon />
        </Button>
        <SettingsSheet open={open} onOpenChange={setOpen} title={sheet.title} description={sheet.description} wide={sheet.wide}>
          {sheet.content}
        </SettingsSheet>
      </div>
    )

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="flex min-h-13 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset"
      >
        {body}
      </button>
      <SettingsSheet open={open} onOpenChange={setOpen} title={sheet.title} description={sheet.description} wide={sheet.wide}>
        {sheet.content}
      </SettingsSheet>
    </>
  )
}

/** The detail sheet: the full existing form for one row, on the right. `wide` for tables (per-phase routing). */
export function SettingsSheet({
  open,
  onOpenChange,
  title,
  description,
  wide = false,
  children,
}: {
  wide?: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className={cn("gap-0", wide ? "data-[side=right]:sm:max-w-[680px]" : "data-[side=right]:sm:max-w-[440px]")}>
        <SheetHeader className="border-b pr-14">
          <SheetTitle>{title}</SheetTitle>
          {description && <SheetDescription>{description}</SheetDescription>}
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      </SheetContent>
    </Sheet>
  )
}
