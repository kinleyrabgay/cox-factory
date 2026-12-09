import { cn } from "@/lib/utils"
import { PHASES, type Phase, type PhaseKey } from "../constants"

/** State of each step: done (success), current (brand, or warning when waiting/stopped), upcoming, skipped. */
function stepState(phases: readonly Phase[], i: number, current: number, skipped: Partial<Record<PhaseKey, string>>) {
  const last = phases.length - 1
  const skip = skipped[phases[i]!.key]
  if (skip) return "skipped" as const
  if (i < current || (i === last && current === last)) return "done" as const
  if (i === current) return "current" as const
  return "upcoming" as const
}

/** The same progress as a thin segmented bar (goal list rows). */
export function PhaseBar({ current, waiting, phases = PHASES, className }: { current: number; waiting: boolean; phases?: readonly Phase[]; className?: string }) {
  const last = phases.length - 1
  return (
    <div className={cn("flex gap-0.5", className)} role="img" aria-label={`Step ${Math.min(current + 1, last + 1)} of ${last + 1}: ${phases[current]?.label}`}>
      {phases.slice(0, last).map((p, i) => (
        <span
          key={p.key}
          className={cn(
            "h-1 flex-1 rounded-full",
            i < current || current === last ? "bg-success/70" : i === current ? (waiting ? "bg-warning" : "bg-brand") : "bg-border"
          )}
        />
      ))}
    </div>
  )
}

/**
 * Goal header progress: one thin segment per step with its label under it, so the whole run reads
 * in a single line. Same states as PhaseStepper (done, current, waiting, skipped with a reason).
 */
export function PhaseTrack({
  current,
  waiting,
  skipped = {},
  phases = PHASES,
  className,
}: {
  current: number
  waiting: boolean
  skipped?: Partial<Record<PhaseKey, string>>
  phases?: readonly Phase[]
  className?: string
}) {
  return (
    <ol className={cn("grid min-w-0 gap-1", className)} style={{ gridTemplateColumns: `repeat(${phases.length}, minmax(0, 1fr))` }} aria-label="Goal progress">
      {phases.map((p, i) => {
        const state = stepState(phases, i, current, skipped)
        const skip = skipped[p.key]
        return (
          <li
            key={p.key}
            aria-current={state === "current" ? "step" : undefined}
            title={skip ? `${p.label}: ${skip}` : `${p.label}${state === "done" ? " · done" : state === "current" ? (waiting ? " · waiting on you" : " · now") : ""}`}
            className="flex min-w-0 flex-col gap-1"
          >
            <span
              aria-hidden
              className={cn(
                "h-1 rounded-full",
                state === "done" && "bg-success/70",
                state === "current" && (waiting ? "bg-warning" : "bg-brand"),
                state === "upcoming" && "bg-border",
                state === "skipped" && "bg-[repeating-linear-gradient(90deg,var(--border)_0_4px,transparent_4px_7px)]"
              )}
            />
            <span
              className={cn(
                "truncate text-[11px]",
                state === "current" ? cn("font-medium", waiting ? "tone-warning tone-text" : "text-brand-ink") : "text-muted-foreground",
                state === "skipped" && "line-through decoration-muted-foreground/40"
              )}
            >
              {p.label}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
