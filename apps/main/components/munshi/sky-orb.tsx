import type { CSSProperties, Ref } from "react"
import { cn } from "@repo/ui/lib/utils"
import "./sky-orb.css"

export type SkyOrbState = "idle" | "listening" | "thinking" | "speaking"

/**
 * Munshi's mark: the sky orb from Gurukul's Saathi (a blue glass sphere, two white bars, a soft glow).
 * Pure CSS and server-safe, so it can sit in the bottom bar and the Talk screen alike (sky-orb.css).
 *
 *   size    px, or any CSS length (the Talk screen passes its fluid `var(--orb)`). Under 40px it only breathes.
 *   state   idle breathes / listening / thinking / speaking, keyframed unless `live`.
 *   live    the swell follows `--lvl` (0..1) on this element, written by the Talk orb from the real audio level.
 *   active  brighter and breathing quicker (the small mark on the page it belongs to).
 */
export function SkyOrb({
    size = 24,
    state = "idle",
    active = false,
    live = false,
    label,
    className,
    style,
    ref,
}: {
    size?: number | string
    state?: SkyOrbState
    active?: boolean
    live?: boolean
    /** A name for screen readers; without it the orb is decoration. */
    label?: string
    className?: string
    style?: CSSProperties
    ref?: Ref<HTMLSpanElement>
}) {
    const band = typeof size === "number" ? (size <= 20 ? "xs" : size < 40 ? "sm" : "md") : "md"
    return (
        <span
            ref={ref}
            role={label ? "img" : undefined}
            aria-label={label}
            aria-hidden={label ? undefined : true}
            className={cn("sky-orb", className)}
            data-state={state}
            data-tone="light"
            data-size={band}
            data-active={active ? "" : undefined}
            data-live={live ? "" : undefined}
            style={{ "--s": typeof size === "number" ? `${size}px` : size, ...style } as CSSProperties}
        >
            <span className="sky-orb-core" />
        </span>
    )
}
