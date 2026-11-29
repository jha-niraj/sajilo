"use client"

import { useEffect, useRef, type MutableRefObject } from "react"
import { cn } from "@repo/ui/lib/utils"
import { SkyOrb } from "./sky-orb"

export type OrbState = "idle" | "listening" | "thinking" | "speaking"

/**
 * Munshi's Talk orb: the sky orb (sky-orb.tsx, same as Gurukul's Saathi) as the button he talks to.
 * - idle: a slow breathe, the sheen drifting, the bars swaying a hair
 * - listening / speaking: the sphere, its bars and its glow swell with the real level (his voice, then Munshi's)
 * - thinking: the inner light turns faster and the bars pulse
 * `levelRef` (0..1) is read in a requestAnimationFrame loop, smoothed, and written as `--lvl` on the orb: one style
 * write when the rounded value changes, never a React render. No loop under reduced motion.
 */
export function Orb({
    state,
    levelRef,
    size = 240,
    onClick,
    label,
    className,
}: {
    state: OrbState
    levelRef?: MutableRefObject<number>
    /** px or any CSS length, e.g. the Talk screen's fluid `var(--orb)` */
    size?: number | string
    onClick?: () => void
    label?: string
    className?: string
}) {
    const ref = useRef<HTMLSpanElement>(null)
    const follows = Boolean(levelRef) && (state === "listening" || state === "speaking")

    useEffect(() => {
        const el = ref.current
        if (!el) return
        el.style.setProperty("--lvl", "0")
        if (!follows || !levelRef || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
        let raf = 0
        let cur = 0
        let shown = -1
        const tick = () => {
            cur += (Math.min(1, Math.max(0, levelRef.current)) - cur) * 0.25
            const v = Math.round(cur * 100) / 100
            if (v !== shown) {
                el.style.setProperty("--lvl", String(v))
                shown = v
            }
            raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
        return () => cancelAnimationFrame(raf)
    }, [follows, levelRef])

    const dim = typeof size === "number" ? `${size}px` : size
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={label}
            className={cn(
                "relative grid shrink-0 place-items-center rounded-full outline-none transition-transform duration-150 active:scale-[0.97] focus-visible:ring-4 focus-visible:ring-sky/30",
                className,
            )}
            style={{ width: dim, height: dim }}
        >
            <SkyOrb ref={ref} size={size} state={state} live={follows} />
        </button>
    )
}
