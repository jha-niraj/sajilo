import "server-only"
import { z } from "zod"
import { makeTool } from "@repo/ai/agent"
import { settleCashDifference } from "@/actions/cash-difference.action"
import { loadCashDifferences } from "@/lib/collection/cash-differences-server"
import { openTotals, settleAmount } from "@/lib/collection/cash-differences"
import { bsDateArg, bsLabel, cardWords, dayArg } from "../resolve"
import { tr, writeStep } from "../write-step"
import type { MunshiToolDef, MunshiWriteDef } from "../types"

const HOW = ["found", "own_pocket", "other"] as const

export const getCashDifferencesDef: MunshiToolDef = {
    name: "getCashDifferences",
    capability: "days where the cash he counted did not match the app (short or extra), which are still open and which are settled",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description:
                "Cash differences: each closed day where counted cash + settlements differs from what the book says was collected. diff < 0 = short, > 0 = extra. Fixing a wrong entry on that day clears it by itself.",
            parameters: z.object({ includeSettled: z.boolean().optional() }),
            execute: async ({ includeSettled }) => {
                const rows = await loadCashDifferences(ctx.collectorId)
                const totals = openTotals(rows)
                return {
                    openShort: totals.short,
                    openExtra: totals.extra,
                    openDays: totals.days,
                    days: rows
                        .filter((r) => includeSettled || r.open)
                        .slice(0, 30)
                        .map((r) => ({
                            date: bsLabel(r.date),
                            collected: r.collected,
                            counted: r.counted,
                            settled: r.settled,
                            diff: r.diff,
                            open: r.open,
                            settlements: r.settlements.map((s) => ({ how: s.how, amount: s.amount, note: s.note })),
                        })),
                }
            },
        }),
}

export const settleCashDifferenceDef: MunshiWriteDef = {
    name: "settleCashDifference",
    kind: "settle_cash",
    capability: "settle a day's cash difference: found it, paid from his own pocket, or other with a note",
    isWrite: true,
    commit: async (p) => {
        await settleCashDifference({
            id: crypto.randomUUID(),
            date: String(p.date),
            amount: Number(p.amount),
            how: p.how as (typeof HOW)[number],
            note: p.note ? String(p.note) : null,
        })
        return { ok: true, message: "settled" }
    },
    build: (ctx) =>
        makeTool({
            description:
                "WRITE ACTION. Settle the whole open cash difference of one day. how: found (he found the missing cash), own_pocket (short: he paid it himself; extra: it was his own money), other (needs a note). If an entry on that day was wrong, fix the entry with markPayment instead. Read getCashDifferences first. Step 1: confirm=false. Step 2: after yes, confirm=true.",
            parameters: z.object({
                on: bsDateArg.optional(),
                daysAgo: z.number().optional(),
                how: z.enum(HOW),
                note: z.string().optional(),
                confirm: z.boolean().optional(),
            }),
            execute: async ({ on, daysAgo, how, note, confirm }) => {
                const date = dayArg(ctx, on, daysAgo)
                if (!date) return { error: "that date is in the future or not a real date" }
                if (how === "other" && !note?.trim()) return { error: "ask him what happened and pass it as note" }
                const [row] = await loadCashDifferences(ctx.collectorId, { start: date, end: date })
                if (!row || !row.open) return { error: `no open cash difference on ${bsLabel(date)}` }
                const amount = settleAmount(row)
                if (how === "found" && amount < 0) return { error: "that day had extra cash, not short: use own_pocket or other" }
                const w = cardWords(ctx.lang)
                const gap = Math.abs(row.diff)
                const howWords =
                    how === "found"
                        ? tr(ctx.lang, "Found it", "भेटियो")
                        : how === "own_pocket"
                          ? amount > 0
                              ? tr(ctx.lang, "Paid from his own pocket", "आफ्नै खल्तीबाट")
                              : tr(ctx.lang, "It was his own money", "आफ्नै पैसा")
                          : note!.trim()
                return writeStep(ctx, settleCashDifferenceDef, {
                    confirm,
                    payload: { date, amount, how, note: note?.trim() || null },
                    title: tr(ctx.lang, `Settle ${w.date(date)}`, `${w.date(date)} मिलाउने`),
                    lines: [row.diff < 0 ? tr(ctx.lang, `${w.rs(gap)} short`, `${w.rs(gap)} कम`) : tr(ctx.lang, `${w.rs(gap)} extra`, `${w.rs(gap)} बढी`), howWords],
                    args: { on, daysAgo, how, note },
                    preview: `Settle ${bsLabel(date)}: Rs ${gap} ${row.diff < 0 ? "short" : "extra"}, ${how}`,
                })
            },
        }),
}
