"use client"

import { useEffect } from "react"
import { ExternalLinkIcon, GitPullRequestIcon, ListTreeIcon, MessageSquareIcon, UserMinusIcon, UserPlusIcon } from "lucide-react"
import type { Goal, GithubItem } from "@shared"
import { githubApi } from "@/lib/api/endpoints"
import { DetailSection, HandoffSection, InspectorPanel, JumpToHandoff } from "@/components/shared/inspector-panel"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { ToneBadge } from "@/components/kit/badge"
import { loadDetail, setAssigned } from "../lib/actions"
import { itemRef } from "../lib/board-view"
import { setGithub, useGithubStore } from "../lib/github-store"
import { useGoalsBySource } from "../lib/source-goal"
import { GoalBadge } from "./goal-badge"
import { ItemTypeIcon } from "./item-type-icon"
import { ItemActions } from "./item-actions-menu"
import { CommentList } from "./inspector-comments"
import { EditableProperties } from "./inspector-properties"
import { SubIssues } from "./inspector-sub-issues"
import { BodyEdit } from "./inspector-text-edit"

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
  const item = board?.items.find((i) => i.id === id) ?? detail?.item
  const viewer = board?.viewer
  const goal = useGoalsBySource("github").get(id)

  useEffect(() => {
    void loadDetail(id)
  }, [id])

  const close = () => setGithub({ openItemId: null })
  if (!item) {
    return (
      <div className="space-y-3 p-5">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-7 w-3/4" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    )
  }
  const mine = !!viewer && item.assignees.some((a) => a.login === viewer.login)

  return (
    <InspectorPanel
      label={`GitHub card ${itemRef(item)}`}
      onClose={close}
      refLine={<RefLine item={item} goal={goal} />}
      title={item.title}
      actions={
        <>
          {item.url && (
            <Button asChild size="sm" variant="outline">
              <a href={item.url} target="_blank" rel="noreferrer noopener">
                <ExternalLinkIcon data-icon="inline-start" /> Open on GitHub
              </a>
            </Button>
          )}
          {item.contentId && viewer && (
            <Button size="sm" variant="ghost" onClick={() => setAssigned(item, !mine)}>
              {mine ? <UserMinusIcon data-icon="inline-start" /> : <UserPlusIcon data-icon="inline-start" />}
              {mine ? "Unassign me" : "Assign me"}
            </Button>
          )}
          <ItemActions item={item} />
          <JumpToHandoff targetId={HANDOFF_ID} />
        </>
      }
    >
      <div className="space-y-5 p-4">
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
              <CommentList itemId={item.id} comments={detail.comments} />
            )}
          </DetailSection>
        )}

        {/* The hand-off closes the card, set apart so it reads as the one thing to do next. */}
        <div className="-mx-4 -mb-4 border-t bg-sunken/40 px-4 pt-4 pb-4">
        <HandoffSection
          id={HANDOFF_ID}
          description="Everything above (title, description, labels, comments) goes along. Add what only you know."
          form={{
            count: 1,
            directContent: "the card details",
            send: (input) => githubApi.handoff({ itemIds: [item.id], ...input }),
            later: { source: "github", ids: [item.id], label: item.number ? `#${item.number}` : item.title },
            onDone: close,
          }}
        />
        </div>
      </div>
    </InspectorPanel>
  )
}

/** "org / repo  #4503  Open  [goal]": the long org name never pushes the number off screen. */
function RefLine({ item, goal }: { item: GithubItem; goal?: Goal }) {
  const [org, repo] = item.repo ? item.repo.split("/") : [undefined, undefined]
  const closed = item.state === "CLOSED" || item.state === "MERGED"
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <ItemTypeIcon item={item} className="size-4" />
      {item.repo ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="flex min-w-0 items-center gap-1 font-mono" tabIndex={0}>
              <span className="max-w-32 truncate">{org}</span>
              <span>/</span>
              <span className="truncate text-foreground/80">{repo}</span>
            </span>
          </TooltipTrigger>
          <TooltipContent>{item.repo}</TooltipContent>
        </Tooltip>
      ) : (
        <span className="font-mono">{itemRef(item)}</span>
      )}
      {item.number !== undefined && <span className="shrink-0 rounded-md border bg-sunken px-1.5 py-0.5 font-mono text-xs text-foreground">#{item.number}</span>}
      {item.state && (
        <ToneBadge size="sm" tone={closed ? "neutral" : "success"} className="capitalize">
          {item.state.toLowerCase()}
        </ToneBadge>
      )}
      {goal && <GoalBadge goal={goal} />}
    </div>
  )
}
