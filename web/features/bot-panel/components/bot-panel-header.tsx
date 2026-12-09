"use client"

import { CheckIcon, ChevronDownIcon, SquareIcon, XIcon } from "lucide-react"
import { BotStatus, ClientMessageType, type Bot } from "@shared"
import { isBusy, STATUS_META } from "@/lib/constants"
import { send } from "@/lib/realtime/socket"
import { useAppStore } from "@/lib/store/app-store"
import { ToneBadge } from "@/components/kit/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { BotAvatar } from "@/components/shared/bot-avatar"
import { useBotModelLabel } from "@/features/models/components/model-label"

/**
 * The docked panel's header, the same height as the top bar so the two read as one line: a bot
 * switcher (name and what it's doing), its status, Stop while it runs, and close.
 */
export function BotPanelHeader({
  bot,
  actions,
  closable = true,
}: {
  bot: Bot
  /** Extra buttons before the status badge (e.g. the BA chat's New chat and History). */
  actions?: React.ReactNode
  closable?: boolean
}) {
  const st = useAppStore((s) => s.statuses[bot.id]) ?? { status: BotStatus.Idle }
  const bots = useAppStore((s) => s.bots)
  const statuses = useAppStore((s) => s.statuses)
  const select = useAppStore((s) => s.select)
  const modelLabel = useBotModelLabel(bot)
  const running = isBusy(st.status)
  const meta = STATUS_META[st.status]

  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b px-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60"
            aria-label={`${bot.name}: switch bot`}
          >
            <BotAvatar bot={bot} showStatus className="size-7 rounded-lg text-sm" />
            <span className="grid min-w-0 leading-tight">
              <span className="flex items-center gap-1 truncate text-sm font-semibold tracking-tight">
                {bot.name}
                <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {running && st.activity ? st.activity : `${bot.role} · ${modelLabel}`}
              </span>
            </span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          {bots.map((b) => {
            const s = statuses[b.id]?.status ?? BotStatus.Idle
            return (
              <DropdownMenuItem key={b.id} onSelect={() => select(b.id)} className="gap-2">
                <BotAvatar bot={b} showStatus className="size-6 rounded-md text-xs" />
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
                <span className="text-xs text-muted-foreground">{STATUS_META[s].label}</span>
                {b.id === bot.id && <CheckIcon />}
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {actions}
      <ToneBadge tone={meta.tone} dot pulse={running} className="shrink-0">
        {meta.label}
      </ToneBadge>
      {running && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="tone-danger tone-text"
          onClick={() => send({ type: ClientMessageType.Stop, botId: bot.id })}
          aria-label={`Stop ${bot.name}`}
          title={`Stop ${bot.name}`}
        >
          <SquareIcon className="size-3.5 fill-current" />
        </Button>
      )}
      {closable && (
        <Button variant="ghost" size="icon-sm" onClick={() => select(null)} aria-label={`Close ${bot.name}`}>
          <XIcon />
        </Button>
      )}
    </div>
  )
}
