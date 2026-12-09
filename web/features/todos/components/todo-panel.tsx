"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { ListTodoIcon, PlusIcon, RocketIcon, Trash2Icon } from "lucide-react"
import type { Todo } from "@shared"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { useIsMember } from "@/features/room/lib/room-store"
import { todoApi, useTodoStore } from "../lib/todo-store"

const DONE_SHOWN = 3

/**
 * Your todos: notes to yourself for next time in this project. The same list as `cox todo`
 * and the terminal UI's Inbox; only you see it.
 */
export function TodoPanel() {
  // Todos are the owner's own notes; team room members don't see them.
  return useIsMember() ? null : <Todos />
}

function Todos() {
  const todos = useTodoStore((s) => s.todos)
  const loaded = useTodoStore((s) => s.loaded)
  const load = useTodoStore((s) => s.load)
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!loaded) void load()
  }, [loaded, load])

  const open = todos.filter((t) => !t.done)
  const done = todos.filter((t) => t.done)

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true)
    try {
      await fn()
      if (ok) toast.success(ok)
      return true
    } catch (e) {
      toast.error((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = () => {
    const t = text.trim()
    if (!t || busy) return
    void act(() => todoApi.add(t)).then((added) => {
      if (added) setText("")
    })
  }

  return (
    <section aria-labelledby="todos-title" className="space-y-3">
      <div className="flex items-baseline gap-2">
        <h2 id="todos-title" className="flex items-center gap-2 text-sm font-semibold">
          <ListTodoIcon className="size-4 text-muted-foreground" aria-hidden /> Your todos
        </h2>
        <span className="text-xs text-muted-foreground tabular-nums">{open.length ? `${open.length} open` : "all done"}</span>
        {done.length > 0 && (
          <Button size="sm" variant="ghost" className="ml-auto h-7 text-xs" disabled={busy} onClick={() => void act(() => todoApi.clearDone(), "Cleared done todos")}>
            Clear done
          </Button>
        )}
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <label htmlFor="todo-new" className="sr-only">
          New todo
        </label>
        <Input id="todo-new" value={text} onChange={(e) => setText(e.target.value)} placeholder="Something to pick up next time…" autoComplete="off" />
        <Button type="submit" size="sm" disabled={!text.trim() || busy}>
          <PlusIcon data-icon="inline-start" /> Add
        </Button>
      </form>

      {open.length === 0 && done.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet. Add notes to yourself here, with <code className="text-xs">cox todo add</code>, or with <kbd className="text-xs">t</kbd> in <code className="text-xs">cox ui</code>.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-surface">
          {[...open, ...done.slice(0, DONE_SHOWN)].map((t) => (
            <TodoRow key={t.id} todo={t} busy={busy} act={act} />
          ))}
        </ul>
      )}
      {done.length > DONE_SHOWN && <p className="text-xs text-muted-foreground">and {done.length - DONE_SHOWN} more done</p>}
    </section>
  )
}

function TodoRow({ todo: t, busy, act }: { todo: Todo; busy: boolean; act: (fn: () => Promise<unknown>, ok?: string) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(t.text)
  const save = () => {
    setEditing(false)
    if (draft.trim() && draft.trim() !== t.text) void act(() => todoApi.update(t.id, { text: draft.trim() }))
    else setDraft(t.text)
  }
  return (
    <li className="group flex items-center gap-3 px-3 py-2">
      <Checkbox id={`todo-${t.id}`} checked={t.done} disabled={busy} onCheckedChange={(v) => void act(() => todoApi.update(t.id, { done: v === true }))} aria-label={t.done ? `Mark "${t.text}" open again` : `Mark "${t.text}" done`} />
      {editing ? (
        <Input
          aria-label="Edit todo"
          className="h-8"
          value={draft}
          autoFocus
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") save()
            if (e.key === "Escape") {
              setDraft(t.text)
              setEditing(false)
            }
          }}
        />
      ) : (
        <button type="button" className={cn("min-w-0 flex-1 truncate text-left text-sm", t.done && "text-muted-foreground line-through")} onClick={() => !t.done && setEditing(true)} title={t.done ? t.text : "Click to edit"}>
          {t.text}
        </button>
      )}
      {t.goalId && <span className="shrink-0 text-xs text-muted-foreground">→ {t.goalId}</span>}
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">#{t.id}</span>
      <div className="flex shrink-0 gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        {!t.done && !t.goalId && (
          <Button size="icon" variant="ghost" className="size-7" disabled={busy} aria-label="Hand to the team as a goal" title="Hand to the team as a goal" onClick={() => void act(async () => {
            const out = await todoApi.toGoal(t.id)
            toast.success(`Started ${out.goal.id}; the Planner is on it.`)
          })}>
            <RocketIcon className="size-3.5" />
          </Button>
        )}
        <Button size="icon" variant="ghost" className="size-7" disabled={busy} aria-label="Delete todo" title="Delete" onClick={() => void act(() => todoApi.remove(t.id))}>
          <Trash2Icon className="size-3.5" />
        </Button>
      </div>
    </li>
  )
}
