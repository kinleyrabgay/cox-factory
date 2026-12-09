"use client"

import { useState } from "react"
import { format, parse } from "date-fns"
import { XIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

const ISO = "yyyy-MM-dd"

/** A date as plain text ("12 Mar 2026"); unset shows a muted "—" that says "Set" on hover. Click opens the calendar. */
export function CompactDate({ value, onChange, label, disabled }: { value: string | null; onChange: (value: string | null) => void; label: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const parsed = value ? parse(value.slice(0, 10), ISO, new Date()) : undefined
  const date = parsed && !Number.isNaN(parsed.getTime()) ? parsed : undefined
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className="group/date -mx-2 flex items-center">
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label={date ? `${label}: ${format(date, "d MMM yyyy")}` : `Set ${label}`}
            className={cn(
              "h-8 rounded-md px-2 text-left text-[13px] tabular-nums outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-50",
              !date && "text-muted-foreground"
            )}
          >
            {date ? (
              format(date, "d MMM yyyy")
            ) : (
              <>
                <span className="group-hover/date:hidden">—</span>
                <span className="hidden group-hover/date:inline">Set</span>
              </>
            )}
          </button>
        </PopoverTrigger>
        {date && !disabled && (
          <button
            type="button"
            aria-label={`Clear ${label}`}
            onClick={() => onChange(null)}
            className="grid size-6 place-items-center rounded-md text-muted-foreground opacity-0 outline-none group-hover/date:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100"
          >
            <XIcon className="size-3.5" />
          </button>
        )}
      </div>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={date}
          defaultMonth={date}
          captionLayout="dropdown"
          onSelect={(d) => {
            if (!d) return
            onChange(format(d, ISO))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
