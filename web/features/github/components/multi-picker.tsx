"use client"

import { useState } from "react"
import { CheckIcon, PlusIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

export interface PickItem {
  value: string
  label: string
  node?: React.ReactNode
}

interface Props {
  items: PickItem[]
  selected: string[]
  onToggle: (value: string, on: boolean) => void
  /** Offer "Create <query>" when the search matches nothing exactly. */
  onCreate?: (name: string) => void
  /** The trigger button's content. */
  children: React.ReactNode
  hint: string
  disabled?: boolean
  className?: string
}

/** A searchable multi-select in a popover that stays open while you toggle. */
export function MultiPicker({ items, selected, onToggle, onCreate, children, hint, disabled, className }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const q = query.trim()
  const canCreate = !!onCreate && q.length > 0 && !items.some((i) => i.label.toLowerCase() === q.toLowerCase())
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setQuery("")
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={cn(
            "flex min-h-8 w-full items-center gap-1.5 rounded-xl border border-dashed px-2 py-1 text-left text-[13px] outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-50",
            className
          )}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <Command>
          <CommandInput placeholder={hint} value={query} onValueChange={setQuery} />
          <CommandList className="max-h-64">
            <CommandEmpty>{canCreate ? "Nothing matches." : "No results."}</CommandEmpty>
            <CommandGroup>
              {items.map((it) => {
                const on = selected.includes(it.value)
                return (
                  <CommandItem key={it.value} value={it.label} onSelect={() => onToggle(it.value, !on)}>
                    <span className="flex min-w-0 flex-1 items-center gap-2 truncate">{it.node ?? it.label}</span>
                    <CheckIcon className={cn("size-4 shrink-0", on ? "opacity-100" : "opacity-0")} />
                  </CommandItem>
                )
              })}
              {canCreate && (
                <CommandItem
                  value={`__create__${q}`}
                  onSelect={() => {
                    onCreate(q)
                    setQuery("")
                  }}
                >
                  <PlusIcon className="size-4" /> Create &ldquo;{q}&rdquo;
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
