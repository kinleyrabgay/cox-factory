import { GoalStatus, TaskStatus, type Goal, type Task } from "@shared"
import { phasesFor, type PhaseKey } from "../constants"

const KEY_OF: Partial<Record<GoalStatus, PhaseKey>> = {
  [GoalStatus.Discovering]: "discover",
  [GoalStatus.Planning]: "plan",
  [GoalStatus.AwaitingApproval]: "review",
  [GoalStatus.Building]: "build",
  [GoalStatus.Securing]: "security",
  [GoalStatus.Testing]: "test",
  [GoalStatus.Verifying]: "verify",
  [GoalStatus.Accepting]: "accept",
  [GoalStatus.Reporting]: "report",
  [GoalStatus.Done]: "done",
}

/** Index into phasesFor(goal). Paused/failed/cancelled goals stay on the step where they stopped. */
export function phaseIndex(goal: Goal, tasks: Task[]): number {
  const phases = phasesFor(goal)
  const at = (key: PhaseKey) => Math.max(0, phases.findIndex((p) => p.key === key))
  const direct = KEY_OF[goal.status]
  if (direct) return at(direct)
  // Held at the quality gate, or proof failed: the goal stopped in Verify.
  if (goal.reason?.startsWith("Quality gate") || goal.reason?.startsWith("Proof failed")) return at("verify")
  if (goal.reason?.startsWith("Acceptance")) return at("accept")
  // Infer where a stopped goal got to from its tasks.
  if (!tasks.length) return at(goal.ba && !goal.requirements ? "discover" : "plan")
  if (tasks.every((t) => t.status === TaskStatus.Done)) return at("report")
  if (tasks.some((t) => t.status !== TaskStatus.Todo)) return at("build")
  return at("review")
}

export const isRunning = (s: GoalStatus) =>
  s === GoalStatus.Discovering ||
  s === GoalStatus.Planning ||
  s === GoalStatus.Building ||
  s === GoalStatus.Securing ||
  s === GoalStatus.Testing ||
  s === GoalStatus.Verifying ||
  s === GoalStatus.Accepting ||
  s === GoalStatus.Reporting

export const isFinished = (s: GoalStatus) =>
  s === GoalStatus.Done || s === GoalStatus.Failed || s === GoalStatus.Cancelled

export const byOrder = (a: Task, b: Task) =>
  a.order - b.order || a.id.localeCompare(b.id, undefined, { numeric: true })

/** Newest goal first (ids are G-n). */
export const newestFirst = (a: Goal, b: Goal) =>
  b.createdAt.localeCompare(a.createdAt)

export function goalProgress(tasks: Task[]) {
  const done = tasks.filter((t) => t.status === TaskStatus.Done).length
  return { done, total: tasks.length }
}
