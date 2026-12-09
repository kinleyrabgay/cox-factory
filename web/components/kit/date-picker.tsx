"use client"

import * as React from "react"
import { format, parse } from "date-fns"
import { CalendarIcon, ClockIcon, XIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { FIELD_CLASS } from "./field"
import { HourColumn, MinuteColumn, PeriodColumn } from "./date-time-picker"

const ISO = "yyyy-MM-dd"

/**
 * A date as `YYYY-MM-DD` (the format GitHub, Asana and the server use), picked from the shadcn
 * calendar in a popover instead of the browser's native date input. `onChange(null)` clears it.
 */
export function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled,
  clearable = true,
  className,
  id,
}: {
  value?: string | null
  onChange: (value: string | null) => void
  placeholder?: string
  disabled?: boolean
  clearable?: boolean
  className?: string
  id?: string
}) {
  const [open, setOpen] = React.useState(false)
  const date = value ? parse(value, ISO, new Date()) : undefined
  const valid = date && !Number.isNaN(date.getTime()) ? date : undefined
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className={cn("relative", className)}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            disabled={disabled}
            className={cn(FIELD_CLASS, "flex w-full items-center gap-2 text-left", !valid && "text-muted-foreground", clearable && valid && "pr-8")}
          >
            <CalendarIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{valid ? format(valid, "EEE, d MMM yyyy") : placeholder}</span>
          </button>
        </PopoverTrigger>
        {clearable && valid && !disabled && (
          <button
            type="button"
            aria-label="Clear date"
            onClick={() => onChange(null)}
            className="absolute top-1/2 right-2 grid size-5 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-3.5" />
          </button>
        )}
      </div>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={valid}
          defaultMonth={valid}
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

/** A time of day as `HH:mm` (24h, as stored), picked from hour / minute / AM-PM columns in a popover. */
export function TimePicker({
  value,
  onChange,
  disabled,
  className,
  id,
}: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  className?: string
  id?: string
}) {
  const [h24, m] = (/^(\d{1,2}):(\d{2})$/.exec(value) ?? [null, "9", "0"]).slice(1).map(Number) as [number, number]
  const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM"
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  const set = (hour12: number, minute: number, p: "AM" | "PM") => {
    const h = (hour12 % 12) + (p === "PM" ? 12 : 0)
    onChange(`${String(h).padStart(2, "0")}:${String(minute).padStart(2, "0")}`)
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button id={id} type="button" disabled={disabled} className={cn(FIELD_CLASS, "flex items-center gap-2 text-left tabular-nums", className)}>
          <ClockIcon className="size-4 shrink-0 text-muted-foreground" />
          <span>
            {String(h12).padStart(2, "0")}:{String(m).padStart(2, "0")} {period}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-1.5" align="start">
        <div className="flex flex-row gap-1">
          <HourColumn selected={h12} onSelect={(v) => set(v, m, period)} />
          <MinuteColumn selected={m} onSelect={(v) => set(h12, v, period)} />
          <PeriodColumn selected={period} onSelect={(v) => set(h12, m, v)} />
        </div>
      </PopoverContent>
    </Popover>
  )
}
