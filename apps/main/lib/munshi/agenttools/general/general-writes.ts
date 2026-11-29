import "server-only"
import { z } from "zod"
import { makeTool } from "@repo/ai/agent"
import { db, and, eq } from "@repo/db"
import { holiday } from "@repo/db/schema"
import { addHoliday, removeHoliday } from "@/actions/settings.action"
import { bsArgToAd, bsDateArg, cardWords } from "../resolve"
import { tr, writeStep } from "../write-step"
import type { MunshiWriteDef } from "../types"

export const addHolidayDef: MunshiWriteDef = {
    name: "addHoliday",
    kind: "add_holiday",
    capability: "make a day a holiday for everyone (no collection due that day)",
    isWrite: true,
    commit: async (p) => {
        await addHoliday(String(p.date), p.label ? String(p.label) : undefined)
        return { ok: true, message: "holiday saved" }
    },
    build: (ctx) =>
        makeTool({
            description: "WRITE ACTION. A holiday for all customers on a BS date (default today): nothing is due that day. Step 1: confirm=false. Step 2: after yes, confirm=true.",
            parameters: z.object({ on: bsDateArg.optional(), label: z.string().optional().describe("e.g. Tihar"), confirm: z.boolean().optional() }),
            execute: async ({ on, label, confirm }) => {
                const date = bsArgToAd(on) ?? ctx.today
                const w = cardWords(ctx.lang)
                return writeStep(ctx, addHolidayDef, {
                    confirm,
                    payload: { date, label: label ?? null },
                    title: tr(ctx.lang, `Holiday: ${w.date(date)}`, `बिदा: ${w.date(date)}`),
                    lines: label ? [label] : [],
                    args: { on, label },
                    preview: `Holiday for everyone on ${w.date(date)}${label ? ` (${label})` : ""}`,
                })
            },
        }),
}

export const removeHolidayDef: MunshiWriteDef = {
    name: "removeHoliday",
    kind: "remove_holiday",
    capability: "cancel a holiday so collection is due that day again",
    isWrite: true,
    commit: async (p) => {
        await removeHoliday(String(p.id))
        return { ok: true, message: "holiday removed" }
    },
    build: (ctx) =>
        makeTool({
            description: "WRITE ACTION. Remove the holiday on a BS date (default today). Step 1: confirm=false. Step 2: after yes, confirm=true.",
            parameters: z.object({ on: bsDateArg.optional(), confirm: z.boolean().optional() }),
            execute: async ({ on, confirm }) => {
                const date = bsArgToAd(on) ?? ctx.today
                const h = await db.query.holiday.findFirst({ where: and(eq(holiday.collectorId, ctx.collectorId), eq(holiday.date, date)) })
                const w = cardWords(ctx.lang)
                if (!h) return { error: `there is no holiday on ${w.date(date)}` }
                return writeStep(ctx, removeHolidayDef, {
                    confirm,
                    payload: { id: h.id },
                    title: tr(ctx.lang, `Cancel holiday: ${w.date(date)}`, `बिदा हटाउने: ${w.date(date)}`),
                    args: { on },
                    preview: `Remove the holiday on ${w.date(date)}`,
                })
            },
        }),
}
