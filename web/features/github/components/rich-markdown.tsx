"use client"

import { useLayoutEffect, useMemo, useRef, useState } from "react"
import type { Components } from "react-markdown"
import { cn } from "@/lib/utils"
import { Markdown } from "@/components/shared/markdown"

const CODE_CAP = 256

/** A code block capped in height, with "Show more" when it is longer (stack traces). */
function CappedPre({ children }: { children?: React.ReactNode }) {
  const ref = useRef<HTMLPreElement>(null)
  const [long, setLong] = useState(false)
  const [open, setOpen] = useState(false)
  useLayoutEffect(() => {
    if (ref.current) setLong(ref.current.scrollHeight > CODE_CAP + 8)
  }, [children])
  return (
    <div className="my-3">
      <pre
        ref={ref}
        style={!open && long ? { maxHeight: CODE_CAP } : undefined}
        className={cn(
          "overflow-auto rounded-xl border bg-sunken p-3 font-mono text-xs leading-relaxed [&>code]:bg-transparent [&>code]:p-0",
          open && "max-h-[70vh]"
        )}
      >
        {children}
      </pre>
      {long && (
        <button type="button" onClick={() => setOpen(!open)} className="mt-1 text-xs font-medium text-brand-ink hover:underline">
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  )
}

const MENTION_HREF = /^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]*$/

const overrides: Components = {
  pre: ({ children }) => <CappedPre>{children}</CappedPre>,
  a: ({ href, children }) =>
    href && MENTION_HREF.test(href) && typeof children === "string" && children.startsWith("@") ? (
      <a href={href} target="_blank" rel="noreferrer noopener" className="rounded-md bg-brand/10 px-1 font-medium text-brand-ink no-underline hover:bg-brand/20">
        {children}
      </a>
    ) : (
      <a href={href} target="_blank" rel="noreferrer noopener" className="font-medium text-brand-ink underline decoration-brand/40 underline-offset-2 hover:decoration-brand">
        {children}
      </a>
    ),
}

const CODE = /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`)/
const MENTION = /(^|[\s({>])@([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))(?![\w@-])/g

/** `@login` outside code becomes a link to the profile; the `a` override styles it as a mention. */
export function linkMentions(text: string): string {
  return text
    .split(CODE)
    .map((part, i) => (i % 2 ? part : part.replace(MENTION, (_m, pre: string, login: string) => `${pre}[@${login}](https://github.com/${login})`)))
    .join("")
}

/** Markdown for GitHub text: highlighted @mentions and long code blocks capped. */
export function GhMarkdown({ text }: { text: string }) {
  const linked = useMemo(() => linkMentions(text), [text])
  return <Markdown text={linked} overrides={overrides} />
}
