import { BotStatus, type Bot } from "@shared"
import { cn } from "@/lib/utils"
import { STATUS_META } from "@/lib/constants"
import { useAppStore } from "@/lib/store/app-store"
import { TONE_CLASS } from "@/components/kit/tone"

/** The bot's initial, one letter, so every avatar reads the same at any size (no emoji). */
const initialOf = (name: string) => name.trim().charAt(0).toUpperCase() || "?"

/** Letter tile tinted with the bot's color; optionally shows its live status dot. */
export function BotAvatar({ bot, className, showStatus = false }: { bot: Bot; className?: string; showStatus?: boolean }) {
  const status = useAppStore((s) => s.statuses[bot.id]?.status ?? BotStatus.Idle)
  return (
    <span
      className={cn("relative grid size-8 shrink-0 place-items-center rounded-lg text-sm font-semibold", className)}
      aria-hidden={showStatus ? undefined : true}
      style={{
        background: `color-mix(in oklch, ${bot.color} 18%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklch, ${bot.color} 35%, transparent)`,
        // The bot's color, pulled toward the text color so the letter stays readable in both themes.
        color: `color-mix(in oklch, ${bot.color} 65%, var(--foreground))`,
      }}
    >
      {initialOf(bot.name)}
      {showStatus && (
        <span
          aria-label={STATUS_META[status].label}
          className={cn(
            TONE_CLASS[STATUS_META[status].tone],
            "tone-solid absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-sidebar",
            status !== BotStatus.Idle && "animate-pulse"
          )}
        />
      )}
    </span>
  )
}
