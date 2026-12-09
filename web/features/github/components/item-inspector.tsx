"use client"

import { useEffect } from "react"
import { ArrowDownIcon, ExternalLinkIcon, GitPullRequestIcon, ListTreeIcon, MessageSquareIcon, UserMinusIcon, UserPlusIcon, XIcon } from "lucide-react"
import type { Goal, GithubItem } from "@shared"
import { githubApi } from "@/lib/api/endpoints"
import { DetailSection, HandoffSection } from "@/components/shared/inspector-panel"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { ToneBadge } from "@/components/kit/badge"
import { Callout } from "@/components/kit/callout"
import { loadDetail, setAssigned } from "../lib/actions"
import { shortRepo } from "../lib/card-view"
import { setGithub, useGithubStore } from "../lib/github-store"
import { useGoalsBySource } from "../lib/source-goal"
import { GoalBadge } from "./goal-badge"
import { ItemTypeIcon } from "./item-type-icon"
import { ItemActions, StateButton } from "./item-actions-menu"
import { CommentList } from "./inspector-comments"
import { EditableProperties } from "./inspector-properties"
import { SubIssues } from "./inspector-sub-issues"
import { BodyEdit, TitleEdit } from "./inspector-text-edit"

const HANDOFF_ID = "github-handoff"

/** Short name for the Inspector switch: "#4503" or "Card". */
export function githubItemLabel(id: string): string {
  const item = useGithubStore.getState().board?.items.find((i) => i.id === id)
  return item?.number !== undefined ? `#${item.number}` : "Card"
}

/** Card details in the Inspector: properties, description, PRs, comments; Assign me; hand-off at the bottom. */
export function GithubItemInspector({ id }: { id: string }) {
  const board = useGithubStore((s) => s.board)
  const detail = useGithubStore((s) => s.details[id])
  const detailError = useGithubStore((s) => s.detailErrors[id])
  const item = board?.items.find((i) => i.id === id) ?? detail?.item
  const viewer = board?.viewer
  const goal = useGoalsBySource("github").get(id)

  useEffect(() => {
    void loadDetail(id)
  }, [id])

  const close = () => setGithub({ openItemId: null })
  if (!item) {
    return detailError ? (
      <div className="p-5">
        <Callout tone="danger" title="Couldn't load this card" action={<Button size="sm" variant="outline" onClick={close}>Close</Button>}>
          {detailError}
        </Callout>
      </div>
    ) : (
      <div className="space-y-3 p-5">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-7 w-3/4" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    )
  }
  const mine = !!viewer && item.assignees.some((a) => a.login === viewer.login)

  return (
    <section aria-label={`GitHub card ${item.repo ? `${shortRepo(item.repo)} ` : ""}${item.number !== undefined ? `#${item.number}` : item.title}`} className="flex h-full min-h-0 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b px-4">
        <RefLine item={item} goal={goal} />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {item.url && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button asChild size="icon-sm" variant="ghost">
                  <a href={item.url} target="_blank" rel="noreferrer noopener" aria-label="Open on GitHub">
                    <ExternalLinkIcon />
                  </a>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Open on GitHub</TooltipContent>
            </Tooltip>
          )}
          <ItemActions item={item} />
          <Button size="icon-sm" variant="ghost" aria-label="Close details" onClick={close}>
            <XIcon />
          </Button>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="space-y-3 px-5 pt-4">
          <TitleEdit item={item} />
          <div className="flex flex-wrap items-center gap-2">
            {item.contentId && viewer && (
              <Button size="sm" variant="outline" onClick={() => setAssigned(item, !mine)}>
                {mine ? <UserMinusIcon data-icon="inline-start" /> : <UserPlusIcon data-icon="inline-start" />}
                {mine ? "Unassign me" : "Assign me"}
              </Button>
            )}
            <StateButton item={item} />
            <Button size="sm" onClick={() => document.getElementById(HANDOFF_ID)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              Hand off <ArrowDownIcon data-icon="inline-end" />
            </Button>
          </div>
        </div>
      <div className="space-y-6 p-5">
        <EditableProperties item={item} />

        {item.linkedPrs.length > 0 && (
          <DetailSection icon={GitPullRequestIcon} title="Linked pull requests" count={item.linkedPrs.length}>
            <ul className="divide-y overflow-hidden rounded-xl border">
              {item.linkedPrs.map((pr) => (
                <li key={pr.url}>
                  <a
                    href={pr.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="flex items-center gap-2 px-3 py-2 text-sm outline-none hover:bg-accent focus-visible:bg-accent"
                  >
                    <GitPullRequestIcon className="size-4 shrink-0 text-success" />
                    <span className="font-mono text-xs text-muted-foreground">#{pr.number}</span>
                    <span className="truncate">{pr.title ?? ""}</span>
                    <ToneBadge size="sm" tone={pr.state === "MERGED" ? "info" : pr.state === "CLOSED" ? "neutral" : "success"} className="ml-auto capitalize">
                      {pr.state.toLowerCase()}
                    </ToneBadge>
                  </a>
                </li>
              ))}
            </ul>
          </DetailSection>
        )}

        <DetailSection title="Description">
          <BodyEdit item={item} body={detail?.body} />
        </DetailSection>

        {item.type === "Issue" && detail && (
          <DetailSection icon={ListTreeIcon} title="Sub-issues" count={detail.subIssues?.length}>
            <SubIssues item={item} detail={detail} />
          </DetailSection>
        )}

        {detail && (
          <DetailSection icon={MessageSquareIcon} title="Comments" count={detail.comments.length}>
            {item.type === "DraftIssue" ? (
              <p className="text-sm text-muted-foreground">Drafts can&apos;t have comments. Convert it to an issue first.</p>
            ) : (
              <CommentList itemId={item.id} repo={item.repo} comments={detail.comments} />
            )}
          </DetailSection>
        )}

        {/* The hand-off closes the card, set apart so it reads as the one thing to do next. */}
        <div className="-mx-5 -mb-5 border-t bg-sunken/40 p-5">
        <HandoffSection
          id={HANDOFF_ID}
          description="Everything above (title, description, labels, comments) goes along. Add what only you know."
          form={{
            count: 1,
            actions: true,
            directContent: "the card details",
            send: (input) => githubApi.handoff({ itemIds: [item.id], ...input }),
            later: { source: "github", ids: [item.id], label: item.number ? `#${item.number}` : item.title },
            onDone: close,
          }}
        />
        </div>
      </div>
      </div>
    </section>
  )
}

/** "#4503 · repo  [Open]": the short repo name; the full name is on hover. */
function RefLine({ item, goal }: { item: GithubItem; goal?: Goal }) {
  const closed = item.state === "CLOSED" || item.state === "MERGED"
  const repo = shortRepo(item.repo)
  return (
    <div className="flex min-w-0 items-center gap-2 text-[13px]">
      <ItemTypeIcon item={item} className="size-4" />
      <span className="min-w-0 truncate font-medium" title={item.repo}>
        {item.number !== undefined && <span className="font-mono">#{item.number}</span>}
        {item.number !== undefined && repo && <span className="text-muted-foreground"> · </span>}
        {repo && <span className="text-muted-foreground">{repo}</span>}
        {item.number === undefined && !repo && "Draft"}
      </span>
      {item.state && (
        <ToneBadge size="sm" tone={closed ? "neutral" : "success"} className="shrink-0 capitalize">
          {item.state.toLowerCase()}
        </ToneBadge>
      )}
      {goal && <GoalBadge goal={goal} />}
    </div>
  )
}
