"use client"

import { useEffect, useMemo } from "react"
import { BookOpenIcon, CircleCheckBigIcon, FileTextIcon, KanbanSquareIcon, UsersIcon, ScrollTextIcon } from "lucide-react"
import { BotStatus, ClientMessageType } from "@shared"
import { isBusy } from "@/lib/constants"
import { send } from "@/lib/realtime/socket"
import { useAppStore } from "@/lib/store/app-store"
import { SetupState, useGithubStore } from "@/features/github/lib/github-store"
import { loadProject } from "@/features/github/lib/actions"

interface Action {
  label: string
  icon: React.ComponentType<{ className?: string }>
  /** Sent as-is, or (draft) put in the composer for the user to finish. */
  text: string
  draft?: boolean
  needs: "board" | "wiki" | "asana" | "none"
}

const ACTIONS: Action[] = [
  { label: "Summarise the board", icon: KanbanSquareIcon, needs: "board", text: "Summarise the GitHub board: what is in each column, what is blocked or stale, and what needs a decision. Use github_board_list." },
  { label: "Who is free?", icon: UsersIcon, needs: "board", text: "Who on the team has capacity this week? Use team_capacity and suggest who could take the next Ready stories." },
  { label: "Release notes from Done", icon: ScrollTextIcon, needs: "board", text: "Write release notes from the cards in the Done column (github_board_list), grouped by feature, in the users' language." },
  { label: "Update the wiki from the board", icon: BookOpenIcon, needs: "wiki", text: "Update the wiki from the board: read the relevant wiki pages (wiki_list, wiki_read), add what changed according to the Done cards, and show me the diff before writing with wiki_write." },
  { label: "Sync Asana with the board", icon: CircleCheckBigIcon, needs: "asana", text: "Compare the Asana tasks (asana_list) with the GitHub board cards (github_board_list): list what is missing or out of date on either side, and propose the changes before making them." },
  { label: "Write stories from notes", icon: FileTextIcon, needs: "none", draft: true, text: "Write user stories from these notes:\n\n" },
]

function run(botId: string, a: Action) {
  if (a.draft) useAppStore.setState({ chatDraft: { botId, text: a.text, at: Date.now() } })
  else send({ type: ClientMessageType.Send, botId, text: a.text })
}

/** Ready-made messages for the BA bot, only for the tools this project has; hidden while the bot works. */
export function ChatQuickActions({ botId }: { botId: string }) {
  const links = useAppStore((s) => s.info?.config.links)
  const board = useGithubStore((s) => !!s.project)
  // The board's connection lives in .cox/github, not in Links: read it so board actions show
  // even when the Board page hasn't been opened yet.
  useEffect(() => {
    if (useGithubStore.getState().setup === SetupState.Loading) void loadProject()
  }, [])
  const busy = useAppStore((s) => isBusy(s.statuses[botId]?.status ?? BotStatus.Idle))
  const have = useMemo(
    () => ({
      board: board || !!links?.some((l) => l.kind === "github-board"),
      wiki: !!links?.some((l) => l.kind === "github-wiki"),
      asana: !!links?.some((l) => l.kind === "asana"),
      none: true,
    }),
    [links, board]
  )
  if (busy) return null
  const shown = ACTIONS.filter((a) => have[a.needs] && (a.needs !== "asana" || have.board))
  if (shown.length === 0) return null
  return (
    <div className="flex shrink-0 flex-wrap gap-1.5 px-3 pt-2 pb-1" role="group" aria-label="Quick actions">
      {shown.map((a) => (
        <button
          key={a.label}
          type="button"
          onClick={() => run(botId, a)}
          title={a.draft ? "Fills the message box" : a.text}
          className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border bg-surface px-2.5 text-[12px] text-foreground/80 transition-colors outline-none hover:bg-sunken hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <a.icon className="size-3.5 text-muted-foreground" />
          {a.label}
        </button>
      ))}
    </div>
  )
}
