"use client"

/* eslint-disable @next/next/no-img-element -- static export: avatars are remote GitHub images */
import { useMemo } from "react"
import type { GithubUser } from "@shared"
import { fuzzyScore, MentionTextarea, type MentionTrigger } from "@/components/shared/mention-textarea"
import { usePeople } from "../hooks/use-board-meta"

type Props = Omit<React.ComponentProps<typeof MentionTextarea>, "triggers"> & {
  /** The card's repo: its assignable people are offered (plus anyone on the board). */
  repo?: string
}

/** A textarea where typing `@` lists people (avatar + login), filtered as you type; Enter/Tab inserts `@login `. */
export function PeopleTextarea({ repo, ...props }: Props) {
  const people = usePeople(repo)
  const triggers = useMemo<Record<string, MentionTrigger>>(() => ({ "@": peopleTrigger(people) }), [people])
  return <MentionTextarea {...props} triggers={triggers} />
}

function peopleTrigger(people: GithubUser[]): MentionTrigger {
  return {
    title: "Mention someone",
    empty: "No one matches",
    suggest: (q) =>
      people
        .map((u) => ({ u, score: fuzzyScore(u.login, q) }))
        .filter((x): x is { u: GithubUser; score: number } => x.score !== null)
        .sort((a, b) => a.score - b.score)
        .slice(0, 8)
        .map(({ u }) => ({
          id: u.login,
          insert: `@${u.login}`,
          label: u.login,
          icon: <img src={u.avatarUrl} alt="" className="size-5 rounded-full bg-muted" />,
        })),
  }
}
