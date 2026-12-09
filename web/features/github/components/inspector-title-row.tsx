"use client"

import type { GithubItem } from "@shared"
import { TitleEdit } from "./inspector-text-edit"

/** Title as the first property row. */
export function InspectorTitleRow({ item }: { item: GithubItem }) {
  return (
    <div className="flex min-h-9 items-center gap-3 py-1.5">
      <dt className="w-24 shrink-0 text-xs text-muted-foreground">Title</dt>
      <dd className="min-w-0 flex-1">
        <TitleEdit item={item} />
      </dd>
    </div>
  )
}
