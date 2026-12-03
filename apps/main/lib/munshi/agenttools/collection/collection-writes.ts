import "server-only"
import { z } from "zod"
import { makeTool } from "@repo/ai/agent"
import { closeDay, reopenDay, syncMarks } from "@/actions/collection.action"
import { createCustomers } from "@/actions/customer.action"
import { activeCustomers, bsDateArg, cardWords, dayArg, matchName, notFound } from "../resolve"
import { tr, writeStep } from "../write-step"
import type { MunshiWriteDef } from "../types"
import { collectionBook, isOpen } from "./book"

const STATUS = ["paid", "shop_closed", "no_money", "clear"] as const
type Status = (typeof STATUS)[number]

const savedOr = (res: Awaited<ReturnType<typeof syncMarks>>) =>
    res.applied.length ? { ok: true, message: "saved" } : { ok: false, message: res.rejected[0]?.reason === "locked" ? "that day is already closed; reopen it first" : "could not save" }

export const markPaymentDef: MunshiWriteDef = {
    name: "markPayment",
    kind: "mark_payment",
    capability: "mark or fix one customer's collection for today or a past day: paid (amount), shop closed, no money, or clear a wrong mark",
    isWrite: true,
    commit: async (p) =>
        savedOr(
            await syncMarks([
                {
                    opId: crypto.randomUUID(),
                    customerId: String(p.customerId),
                    date: String(p.date),
                    status: p.status === "clear" ? "pending" : (p.status as Exclude<Status, "clear">),
                    amountReceived: Number(p.amount) || 0,
                    markedAt: new Date().toISOString(),
                },
            ]),
        ),
    build: (ctx) =>
        makeTool({
            description:
                "WRITE ACTION. Mark one customer's collection. Default today; give `on` (BS date) or daysAgo (1 = yesterday) to fix a past day - it REPLACES what was marked that day. " +
                "status clear = remove a wrong mark (back to not marked). Step 1: confirm=false (Confirm card, nothing saved). Step 2: only after he says yes, confirm=true with the same arguments.",
            parameters: z.object({
                name: z.string().describe("Customer name as in the list"),
                status: z.enum(STATUS),
                amount: z.number().optional().describe("Rupees received, only for paid. Omit to use their daily amount."),
                on: bsDateArg.optional(),
                daysAgo: z.number().optional(),
                confirm: z.boolean().optional(),
            }),
            execute: async ({ name, status, amount, on, daysAgo, confirm }) => {
                const m = matchName(await activeCustomers(ctx), name)
                if (!m.hit) return notFound(m.candidates)
                const date = dayArg(ctx, on, daysAgo)
                if (!date) return { error: "that date is in the future or not a real date" }
                const amt = status === "paid" ? Math.round(amount || m.hit.defaultAmount) : 0
                const w = cardWords(ctx.lang)
                const label =
                    status === "paid" ? w.paid(amt) : status === "shop_closed" ? w.shopClosed : status === "no_money" ? w.noMoney : tr(ctx.lang, "Clear the mark", "चिन्ह हटाउने")
                return writeStep(ctx, markPaymentDef, {
                    confirm,
                    payload: { customerId: m.hit.id, status, amount: amt, date },
                    title: `${m.hit.name}: ${label}`,
                    lines: [w.date(date)],
                    args: { name: m.hit.name, status, amount: amt, on, daysAgo },
                    preview: `${m.hit.name}: ${status === "paid" ? `Rs ${amt}` : status.replace("_", " ")} on ${w.date(date)}`,
                })
            },
        }),
}

export const markRemainingDef: MunshiWriteDef = {
    name: "markRemaining",
    kind: "mark_many",
    capability: "mark everyone still left today as paid their daily amount in one go ('sabai le diyo', 'everyone else paid'), with exceptions",
    isWrite: true,
    commit: async (p) => {
        const ids = p.customerIds as string[]
        const amounts = p.amounts as number[]
        const date = String(p.date)
        const res = await syncMarks(ids.map((customerId, i) => ({ opId: crypto.randomUUID(), customerId, date, status: "paid" as const, amountReceived: amounts[i] ?? 0, markedAt: new Date().toISOString() })))
        return res.applied.length ? { ok: true, message: `saved ${res.applied.length}` } : savedOr(res)
    },
    build: (ctx) =>
        makeTool({
            description:
                "WRITE ACTION. Everyone NOT marked yet today paid their daily amount, except the names in `except`. One Confirm card for all. " +
                "Step 1: confirm=false. Step 2: after yes, confirm=true with the same arguments.",
            parameters: z.object({ except: z.array(z.string()).optional(), confirm: z.boolean().optional() }),
            execute: async ({ except, confirm }) => {
                const { rows } = await collectionBook(ctx)
                const skip = new Set<string>()
                for (const n of except ?? []) {
                    const m = matchName(rows.map((r) => ({ id: r.c.id, name: r.c.name })), n)
                    if (!m.hit) return notFound(m.candidates)
                    skip.add(m.hit.id)
                }
                const list = rows.filter((r) => isOpen(r) && !skip.has(r.c.id))
                if (!list.length) return { error: "nobody is left to mark today" }
                const total = list.reduce((s, r) => s + r.c.defaultAmount, 0)
                const w = cardWords(ctx.lang)
                return writeStep(ctx, markRemainingDef, {
                    confirm,
                    payload: { customerIds: list.map((r) => r.c.id), amounts: list.map((r) => r.c.defaultAmount), date: ctx.today },
                    title: tr(ctx.lang, `${list.length} paid: ${w.rs(total)}`, `${list.length} जनाले दिए: ${w.rs(total)}`),
                    lines: [list.map((r) => r.c.name).join(", ")],
                    args: { except },
                    preview: `${list.length} customers paid their daily amount, Rs ${total} in all: ${list.map((r) => r.c.name).join(", ")}`,
                })
            },
        }),
}

export const closeDayDef: MunshiWriteDef = {
    name: "closeDay",
    kind: "close_day",
    capability: "close today's collection with the cash he counted",
    isWrite: true,
    commit: async (p) => {
        await closeDay(String(p.date), p.counted === null ? null : Number(p.counted))
        return { ok: true, message: "day closed" }
    },
    build: (ctx) =>
        makeTool({
            description: "WRITE ACTION. Close the day (no more changes to it) with the cash he counted. Read getTodayStatus first so you can tell him the difference. Step 1: confirm=false. Step 2: after yes, confirm=true.",
            parameters: z.object({ counted: z.number().optional().describe("cash he counted"), on: bsDateArg.optional(), confirm: z.boolean().optional() }),
            execute: async ({ counted, on, confirm }) => {
                const date = dayArg(ctx, on)
                if (!date) return { error: "that date is in the future or not a real date" }
                const w = cardWords(ctx.lang)
                return writeStep(ctx, closeDayDef, {
                    confirm,
                    payload: { date, counted: counted ?? null },
                    title: tr(ctx.lang, `Close ${w.date(date)}`, `${w.date(date)} बन्द गर्ने`),
                    lines: counted !== undefined ? [tr(ctx.lang, `Counted ${w.rs(counted)}`, `गनेको ${w.rs(counted)}`)] : [],
                    args: { counted, on },
                    preview: `Close ${w.date(date)}${counted !== undefined ? ` with Rs ${counted} counted` : ""}`,
                })
            },
        }),
}

export const reopenDayDef: MunshiWriteDef = {
    name: "reopenDay",
    kind: "reopen_day",
    capability: "reopen a closed day so it can be changed",
    isWrite: true,
    commit: async (p) => {
        await reopenDay(String(p.date))
        return { ok: true, message: "day reopened" }
    },
    build: (ctx) =>
        makeTool({
            description: "WRITE ACTION. Reopen a closed day (default today) so entries can be fixed. Step 1: confirm=false. Step 2: after yes, confirm=true.",
            parameters: z.object({ on: bsDateArg.optional(), daysAgo: z.number().optional(), confirm: z.boolean().optional() }),
            execute: async ({ on, daysAgo, confirm }) => {
                const date = dayArg(ctx, on, daysAgo)
                if (!date) return { error: "that date is in the future or not a real date" }
                const w = cardWords(ctx.lang)
                return writeStep(ctx, reopenDayDef, {
                    confirm,
                    payload: { date },
                    title: tr(ctx.lang, `Reopen ${w.date(date)}`, `${w.date(date)} फेरि खोल्ने`),
                    args: { on, daysAgo },
                    preview: `Reopen ${w.date(date)}`,
                })
            },
        }),
}

export const addCustomerDef: MunshiWriteDef = {
    name: "addCustomer",
    kind: "add_customer",
    capability: "add a new customer at the end of his route",
    isWrite: true,
    commit: async (p) => {
        const res = await createCustomers([{ name: String(p.name), defaultAmount: Number(p.dailyAmount), phone: p.phone ? String(p.phone) : null, schemeNo: p.schemeNo ? String(p.schemeNo) : null }])
        return { ok: res.count === 1, message: res.count === 1 ? "added" : "could not add" }
    },
    build: (ctx) =>
        makeTool({
            description: "WRITE ACTION. Add a new collection customer at the end of the route. Step 1: confirm=false (preview + Confirm card). Step 2: after he says yes, confirm=true with the same arguments.",
            parameters: z.object({
                name: z.string(),
                dailyAmount: z.number().describe("Rupees he collects from them each day"),
                phone: z.string().optional(),
                schemeNo: z.string().optional().describe("the bank's scheme number (योजना), only if he says it"),
                confirm: z.boolean().optional(),
            }),
            execute: async ({ name, dailyAmount, phone, schemeNo, confirm }) => {
                const nm = name.trim()
                const amt = Math.round(dailyAmount)
                if (!nm || !(amt > 0)) return { error: "need a name and a daily amount above zero" }
                const w = cardWords(ctx.lang)
                return writeStep(ctx, addCustomerDef, {
                    confirm,
                    payload: { name: nm, dailyAmount: amt, phone: phone ?? null, schemeNo: schemeNo?.trim() || null },
                    title: w.newCustomer(nm),
                    lines: [w.daily(amt), ...(phone ? [phone] : []), ...(schemeNo?.trim() ? [tr(ctx.lang, `Scheme no. ${schemeNo.trim()}`, `योजना ${schemeNo.trim()}`)] : [])],
                    args: { name: nm, dailyAmount: amt, phone, schemeNo },
                    preview: `Add ${nm}, Rs ${amt} daily`,
                })
            },
        }),
}
