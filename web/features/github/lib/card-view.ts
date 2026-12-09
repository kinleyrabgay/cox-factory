import type { GithubField, GithubItem } from "@shared"

/** "org/repo" → "repo". */
export const shortRepo = (repo: string | undefined): string | undefined => repo?.split("/").pop() || undefined

/** The date field a card's due date comes from: Due / End / Deadline / Target. */
export function dueField(fields: GithubField[]): GithubField | undefined {
  const dates = fields.filter((f) => f.type === "DATE")
  return dates.find((f) => /due|deadline/i.test(f.name)) ?? dates.find((f) => /end|target|finish/i.test(f.name))
}

/** A card's due date as YYYY-MM-DD, if the board has a due field and it is set. */
export const dueDate = (item: GithubItem, field: GithubField | undefined): string | undefined =>
  field ? (item.fields?.[field.id]?.date ?? item.fields?.[field.id]?.display) || undefined : undefined

/** Priority name → dot colour class. */
export function priorityDot(priority: string): string {
  const p = priority.toLowerCase()
  if (/urgent|critical|blocker|highest|p0|^0/.test(p)) return "bg-danger"
  if (/high|p1|^1/.test(p)) return "bg-warning"
  if (/medium|normal|med|p2|^2/.test(p)) return "bg-info"
  return "bg-muted-foreground/50"
}

/** "12 Mar" (with the year when it isn't this one) from YYYY-MM-DD. */
export function shortDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) })
}

/** Past today and the card still open. */
export const overdue = (iso: string, item: GithubItem): boolean =>
  item.state !== "CLOSED" && item.state !== "MERGED" && iso.slice(0, 10) < new Date().toISOString().slice(0, 10)
