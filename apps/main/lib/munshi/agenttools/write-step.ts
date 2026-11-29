import "server-only"
import type { MunshiToolContext, MunshiWriteDef } from "./types"

/** English for the model and the card, Nepali on the card when the app is in Nepali. */
export const tr = (lang: "ne" | "en", en: string, ne: string) => (lang === "ne" ? ne : en)

/**
 * The preview/confirm step every write tool shares: confirm=false shows a Confirm card and saves
 * nothing; confirm=true (after his yes) claims the one write slot of the turn and commits once.
 */
export async function writeStep(
    ctx: MunshiToolContext,
    def: MunshiWriteDef,
    o: { confirm?: boolean; payload: Record<string, unknown>; title: string; lines?: string[]; args: Record<string, unknown>; preview: string },
) {
    if (!o.confirm) {
        ctx.propose({ kind: def.kind, title: o.title, lines: o.lines ?? [], payload: o.payload, call: { tool: def.name, args: o.args } })
        return { preview: o.preview, saved: false, next: "nothing is saved yet: tell him what you prepared and ask him to confirm" }
    }
    const slot = ctx.claimWriteSlot(def.name)
    if (slot) return slot
    return ctx.commit(def.kind, o.payload, () => def.commit(o.payload, ctx))
}
