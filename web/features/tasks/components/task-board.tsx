"use client"

import { useMemo, useState } from "react"
import { KanbanSquareIcon, PlusIcon, RocketIcon } from "lucide-react"
import { GoalStatus, TaskStatus } from "@shared"
import { GoalTab } from "@/lib/constants"
import { ALL_TASKS, useAppStore } from "@/lib/store/app-store"
import { Button } from "@/components/ui/button"
import { EmptyState, LoadingState } from "@/components/kit/state-view"
import { ErrorBoundary } from "@/components/shared/error-boundary"
import { PageActions } from "@/components/layout/page-actions"
import { GoalSecurityPanel } from "@/features/security/components/goal-security-panel"
import { TASK_COLUMNS } from "../constants"
import { byOrder, newestFirst } from "../lib/goal-phase"
import { ApprovalBanner } from "./approval-banner"
import { GoalHeader } from "./goal-header"
import { GoalSwitcher } from "./goal-switcher"
import { GoalTabs } from "./goal-tabs"
import { ChangesPanel } from "./changes-panel"
import { GoalTimeline } from "@/features/replay/components/goal-timeline"
import { ProofPanel } from "@/features/proof/components/proof-panel"
import { PlanPanel } from "@/features/factory/components/plan-panel"
import { PlanSection } from "./goal-sections"
import { GoalDiscussion } from "@/features/room/components/goal-discussion"
import { canDecide, isMember, useRoomStore } from "@/features/room/lib/room-store"
import { NewGoalDialog } from "./new-goal-dialog"
import { QUICK_ADD_ID, QuickAddTask } from "./quick-add-task"
import { TaskColumn } from "./task-column"
import { inRepoView, useWorkspaceStore } from "@/features/workspaces/lib/workspace-store"
import { GoalRepoTabs } from "@/features/workspaces/components/goal-repo-tabs"

/**
 * Work: the selected goal (plan review, progress, tasks) across the full width. Goals are picked from
 * the switcher in the header, so the page keeps room for the docked bot panel.
 */
export function TaskBoard() {
  const loaded = useAppStore((s) => s.info !== null)
  const allGoals = useAppStore((s) => s.goals)
  const allTasks = useAppStore((s) => s.tasks)
  const selectedGoalId = useAppStore((s) => s.selectedGoalId)
  const selectGoal = useAppStore((s) => s.selectGoal)
  const goalTab = useAppStore((s) => s.goalTab)
  const [creating, setCreating] = useState(false)
  // Multi-repo workspaces: the repo switcher narrows the board to one repo's tasks (and the goals that have some).
  const workspace = useWorkspaceStore((s) => s.workspace)
  const repoView = useWorkspaceStore((s) => s.repo)
  const tasks = useMemo(() => (repoView ? allTasks.filter((t) => inRepoView(t, workspace, repoView)) : allTasks), [allTasks, workspace, repoView])
  const goals = useMemo(
    () => (repoView ? allGoals.filter((g) => !allTasks.some((t) => t.goalId === g.id) || tasks.some((t) => t.goalId === g.id)) : allGoals),
    [allGoals, allTasks, tasks, repoView]
  )

  const sortedGoals = useMemo(() => [...goals].sort(newestFirst), [goals])
  const current = sortedGoals.find((g) => g.id === selectedGoalId) ?? (selectedGoalId === ALL_TASKS ? undefined : sortedGoals[0])
  const selectedKey = current?.id ?? ALL_TASKS

  // Tasks without a (still existing) goal.
  const loose = useMemo(() => tasks.filter((t) => !t.goalId || !goals.some((g) => g.id === t.goalId)), [tasks, goals])
  const visible = useMemo(() => (current ? tasks.filter((t) => t.goalId === current.id) : loose).sort(byOrder), [tasks, loose, current])
  const member = useRoomStore((s) => isMember(s.me))
  const decides = useRoomStore((s) => canDecide(s.me))
  const nextOrder = visible.reduce((m, t) => Math.max(m, t.order), 0) + 1

  const actions = !decides ? null : (
    <PageActions>
      <Button size="sm" onClick={() => setCreating(true)}>
        <PlusIcon data-icon="inline-start" /> New goal
      </Button>
    </PageActions>
  )
  const dialog = <NewGoalDialog open={creating} onOpenChange={setCreating} />
  const switcher = (
    <GoalSwitcher
      goals={sortedGoals}
      tasks={tasks}
      current={current}
      selected={selectedKey}
      looseCount={loose.length}
      allKey={ALL_TASKS}
      onSelect={selectGoal}
      onNew={decides ? () => setCreating(true) : undefined}
    />
  )

  if (!loaded) return <LoadingState label="Loading goals…" className="absolute inset-0" />

  if (!allGoals.length && !allTasks.length) {
    return (
      <div className="absolute inset-0 grid place-items-center p-6">
        {actions}
        <EmptyState
          icon={KanbanSquareIcon}
          title="No goals yet"
          description="Give the team a goal. The Planner breaks it into tasks for you to review, then the Developer builds and QA tests."
          action={
            <Button onClick={() => setCreating(true)}>
              <RocketIcon data-icon="inline-start" /> New goal
            </Button>
          }
        />
        {dialog}
      </div>
    )
  }

  return (
    <div className="absolute inset-0 flex">
      {actions}

      {/* One scroll for the pane: header, then sticky tabs, then a board that fills the screen below them. */}
      <section className="min-w-0 flex-1 overflow-y-auto" aria-label={current ? `${current.id}: ${current.title}` : "Tasks without a goal"}>
        <div className="space-y-3 px-5 pt-4 pb-3">
          {current?.status === GoalStatus.AwaitingApproval && <ApprovalBanner goal={current} taskCount={allTasks.filter((t) => t.goalId === current.id).length} />}
          {current ? (
            <GoalHeader goal={current} tasks={visible} switcher={switcher} />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {switcher}
              <span className="text-sm text-muted-foreground tabular-nums">
                {loose.length} {loose.length === 1 ? "task" : "tasks"}
              </span>
            </div>
          )}
        </div>

        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-y bg-background/95 px-5 py-2 backdrop-blur">
          {current && <GoalTabs goalId={current.id} />}
          {(!current || goalTab === GoalTab.Tasks) && !member && <QuickAddTask goalId={current?.id} nextOrder={nextOrder} />}
        </div>

        {current && goalTab === GoalTab.Plan ? (
          <div className="px-5 py-4">
            {/* One place for the plan: the Planner's approach (editable), then the committed .plans/ folder. */}
            <div className="mx-auto max-w-4xl space-y-4">
              {current.plan && <PlanSection goal={current} />}
              <ErrorBoundary label="Plan" key={current.id}>
                <PlanPanel goal={current} />
              </ErrorBoundary>
            </div>
          </div>
        ) : current && goalTab === GoalTab.Security ? (
          <div className="px-5 py-4">
            <ErrorBoundary label="Security" key={current.id}>
              <GoalSecurityPanel goalId={current.id} />
            </ErrorBoundary>
          </div>
        ) : current && goalTab === GoalTab.Changes ? (
          <div className="flex h-[max(28rem,calc(100svh-11rem))] flex-col px-5 py-4">
            <ErrorBoundary label="Changes" key={current.id}>
              <GoalRepoTabs goal={current}>{(repo) => <ChangesPanel key={repo ?? ""} goal={current} repo={repo} />}</GoalRepoTabs>
            </ErrorBoundary>
          </div>
        ) : current && goalTab === GoalTab.Proof ? (
          <div className="px-5 py-4">
            <ErrorBoundary label="Proof" key={current.id}>
              <ProofPanel goal={current} />
            </ErrorBoundary>
          </div>
        ) : current && goalTab === GoalTab.Discussion ? (
          <div className="px-5 py-4">
            <ErrorBoundary label="Discussion" key={current.id}>
              <GoalDiscussion goal={current} />
            </ErrorBoundary>
          </div>
        ) : current && goalTab === GoalTab.Timeline ? (
          <div className="px-5 py-4">
            <ErrorBoundary label="Timeline" key={current.id}>
              <GoalTimeline goalId={current.id} />
            </ErrorBoundary>
          </div>
        ) : (
          <div className="flex h-[max(24rem,calc(100svh-11rem))] gap-2.5 overflow-x-auto px-5 py-3">
            {TASK_COLUMNS.map((col) => (
              <TaskColumn
                key={col.status}
                {...col}
                tasks={visible.filter((t) => t.status === col.status)}
                onAdd={col.status === TaskStatus.Todo && !member ? () => document.getElementById(QUICK_ADD_ID)?.focus() : undefined}
              />
            ))}
          </div>
        )}
      </section>
      {dialog}
    </div>
  )
}
