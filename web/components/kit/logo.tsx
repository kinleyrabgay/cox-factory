import { cn } from "@/lib/utils"

/** The open ring of the Cox "C"; its gap faces right, toward the teal dot (the agent). 512-unit space. */
const RING = "M338.90 311.92A100 100 0 1 1 338.90 200.08"
const TEAL = "#2DD4BF"
const NAVY = "#0F172A"
const WHITE = "#F8FAFC"

/** The Cox glyph: the C ring in currentColor with the teal dot. Use on surfaces that already carry the brand. */
export function LogoGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="128 128 256 256" className={className} aria-hidden>
      <path d={RING} fill="none" stroke="currentColor" strokeWidth="42" strokeLinecap="round" />
      <circle cx="349" cy="256" r="31" fill={TEAL} />
    </svg>
  )
}

/** The app mark: the C and dot on the navy rounded tile. Fixed colors, so it reads the same in light and dark. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={cn("size-9 shrink-0", className)} aria-hidden>
      <rect width="512" height="512" rx="112" fill={NAVY} />
      <g transform="translate(256 256) scale(1.24) translate(-256 -256)">
        <path d={RING} fill="none" stroke={WHITE} strokeWidth="42" strokeLinecap="round" />
        <circle cx="349" cy="256" r="31" fill={TEAL} />
      </g>
    </svg>
  )
}
