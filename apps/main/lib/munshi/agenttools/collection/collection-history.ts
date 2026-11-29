import "server-only"
import { z } from "zod"
import { makeTool } from "@repo/ai/agent"
import { adDayOfWeek, addAdDays, adToBs, bsMonthRange, formatBsMonth } from "@repo/calendar"
import { getSettings } from "@/lib/collection/server"
import { db, and, eq } from "@repo/db"
import { collectionDay } from "@repo/db/schema"
import { bsDateArg, dayArg, matchName, notFound } from "../resolve"
import type { MunshiToolDef } from "../types"
import { collectionBook, dayLabel, entriesBetween, owedBefore } from "./book"

export const getDuesDef: MunshiToolDef = {
    name: "getDues",
    capability: "who owes from missed days (most first), who has not paid for several days, who paid in advance, total still out",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description:
                "Collection dues for every customer, biggest first: money owed from missed days (before today) and how many days, plus advance paid ahead. " +
                "minDays keeps only customers with at least that many missed days.",
            parameters: z.object({ minDays: z.number().optional() }),
            execute: async ({ minDays }) => {
                const { rows } = await collectionBook(ctx)
                const owing = rows
                    .filter((r) => r.ledger.arrears > 0 && r.ledger.arrearsDays >= (minDays ?? 1))
                    .sort((a, b) => b.ledger.arrears - a.ledger.arrears)
                    .map((r) => ({ name: r.c.name, daily: r.c.defaultAmount, ...owedBefore(r), oldest_unpaid: dayLabel(r.ledger.days.find((d) => d.outstanding > 0 && d.date < ctx.today)?.date ?? ctx.today) }))
                return {
                    total_owed_from_missed_days: rows.reduce((s, r) => s + r.ledger.arrears, 0),
                    customers_owing: owing.length,
                    owing,
                    nobody_owes: rows.filter((r) => r.ledger.arrears === 0).map((r) => r.c.name),
                    paid_in_advance: rows.filter((r) => r.ledger.advance > 0).map((r) => ({ name: r.c.name, advance: r.ledger.advance })),
                }
            },
        }),
}

export const getDayDef: MunshiToolDef = {
    name: "getDay",
    capability: "any past day (yesterday, last Sunday, Mangsir 10): what was collected, from whom, who missed, cash counted",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description: "One day's collection: total, every customer's status and amount, who missed, counted cash and whether it was closed. Give a BS date or daysAgo (1 = yesterday).",
            parameters: z.object({ on: bsDateArg.optional(), daysAgo: z.number().optional() }),
            execute: async ({ on, daysAgo }) => {
                const day = dayArg(ctx, on, daysAgo)
                if (!day) return { error: "that date is in the future or not a real date" }
                const [{ rows }, entries, closed] = await Promise.all([
                    collectionBook(ctx),
                    entriesBetween(ctx, day, day),
                    db.query.collectionDay.findFirst({ where: and(eq(collectionDay.collectorId, ctx.collectorId), eq(collectionDay.date, day)) }),
                ])
                const names = new Map(rows.map((r) => [r.c.id, r.c.name]))
                const list = entries.filter((e) => names.has(e.customerId))
                return {
                    date: dayLabel(day),
                    collected: list.reduce((s, e) => s + e.amountReceived, 0),
                    paid: list.filter((e) => e.amountReceived > 0).map((e) => ({ name: names.get(e.customerId), amount: e.amountReceived })),
                    missed: list.filter((e) => ["shop_closed", "no_money"].includes(e.status)).map((e) => ({ name: names.get(e.customerId), why: e.status.replace("_", " ") })),
                    not_marked: list.filter((e) => e.status === "pending").map((e) => names.get(e.customerId)),
                    holiday: list.some((e) => e.status === "holiday"),
                    closed: closed?.lockedAt ? { counted_cash: closed.countedCash } : false,
                }
            },
        }),
}

export const getRecentDaysDef: MunshiToolDef = {
    name: "getRecentDays",
    capability: "day-by-day totals for the last few days or weeks, average per day, best and worst day",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description: "Collected per day for the last N days (default 7, up to 62), with the total, average per working day, best and worst day.",
            parameters: z.object({ days: z.number().optional() }),
            execute: async ({ days }) => {
                const n = Math.min(Math.max(Math.round(days || 7), 1), 62)
                const from = addAdDays(ctx.today, -(n - 1))
                const [entries, settings] = await Promise.all([entriesBetween(ctx, from, ctx.today), getSettings(ctx.collectorId)])
                const per: { date: string; collected: number; working: boolean }[] = []
                for (let d = from; d <= ctx.today; d = addAdDays(d, 1)) {
                    const list = entries.filter((e) => e.date === d)
                    per.push({ date: d, collected: list.reduce((s, e) => s + e.amountReceived, 0), working: settings.workingDays.includes(adDayOfWeek(d)) && !list.some((e) => e.status === "holiday") })
                }
                const work = per.filter((p) => p.working)
                const sorted = [...work].sort((a, b) => b.collected - a.collected)
                const total = per.reduce((s, p) => s + p.collected, 0)
                return {
                    from: dayLabel(from),
                    to: dayLabel(ctx.today),
                    total,
                    average_per_working_day: work.length ? Math.round(total / work.length) : 0,
                    best_day: sorted[0] ? { date: dayLabel(sorted[0].date), collected: sorted[0].collected } : null,
                    worst_day: sorted.at(-1) ? { date: dayLabel(sorted.at(-1)!.date), collected: sorted.at(-1)!.collected } : null,
                    days: per.map((p) => ({ date: dayLabel(p.date), collected: p.collected, ...(p.working ? {} : { off: true }) })),
                }
            },
        }),
}

export const getMonthTotalDef: MunshiToolDef = {
    name: "getMonthTotal",
    capability: "total collected in a Bikram Sambat month, compared with the month before, with every customer's total and who paid nothing",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description: "Total collected in a BS month (default: this month, up to today), the previous month's total for comparison, days collected, average per day, each customer's total (biggest first) and who paid nothing.",
            parameters: z.object({
                year: z.number().optional(),
                month: z.number().optional().describe("1-12, Baishakh = 1"),
            }),
            execute: async ({ year, month }) => {
                const b = adToBs(ctx.today)
                const y = year || b.year
                const mo = month || b.month
                const r = bsMonthRange(y, mo)
                const prev = mo === 1 ? { y: y - 1, m: 12 } : { y, m: mo - 1 }
                const pr = bsMonthRange(prev.y, prev.m)
                const end = r.end < ctx.today ? r.end : ctx.today
                if (r.start > ctx.today) return { error: "that month has not started yet" }
                const [{ rows }, inMonth, inPrev] = await Promise.all([collectionBook(ctx), entriesBetween(ctx, r.start, end), entriesBetween(ctx, pr.start, pr.end)])
                const by = new Map<string, number>()
                for (const e of inMonth) by.set(e.customerId, (by.get(e.customerId) ?? 0) + e.amountReceived)
                const total = inMonth.reduce((s, e) => s + e.amountReceived, 0)
                const daysWithMoney = new Set(inMonth.filter((e) => e.amountReceived > 0).map((e) => e.date)).size
                const perCustomer = rows.map((x) => ({ name: x.c.name, total: by.get(x.c.id) ?? 0 })).sort((a, z2) => z2.total - a.total)
                return {
                    month: formatBsMonth(y, mo, "en"),
                    up_to: dayLabel(end),
                    total,
                    days_collected: daysWithMoney,
                    average_per_day: daysWithMoney ? Math.round(total / daysWithMoney) : 0,
                    previous_month: { month: formatBsMonth(prev.y, prev.m, "en"), total: inPrev.reduce((s, e) => s + e.amountReceived, 0) },
                    customers: perCustomer,
                    paid_nothing: perCustomer.filter((p) => p.total === 0).map((p) => p.name),
                }
            },
        }),
}

export const getCustomerHistoryDef: MunshiToolDef = {
    name: "getCustomerHistory",
    capability: "one customer's day-by-day record for a month (or the last N days): paid, missed, late, still owed",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description: "One customer's days: status, expected, received, still owed for each day, plus totals. Default this BS month; or give year+month, or lastDays.",
            parameters: z.object({
                name: z.string(),
                year: z.number().optional(),
                month: z.number().optional().describe("1-12"),
                lastDays: z.number().optional(),
            }),
            execute: async ({ name, year, month, lastDays }) => {
                const { rows } = await collectionBook(ctx)
                const m = matchName(rows.map((r) => ({ ...r, name: r.c.name })), name)
                if (!m.hit) return notFound(m.candidates)
                const b = adToBs(ctx.today)
                const range = lastDays ? { start: addAdDays(ctx.today, -(Math.min(lastDays, 92) - 1)), end: ctx.today } : bsMonthRange(year || b.year, month || b.month)
                const days = m.hit.ledger.days.filter((d) => d.date >= range.start && d.date <= range.end)
                return {
                    name: m.hit.c.name,
                    from: dayLabel(range.start),
                    to: dayLabel(range.end < ctx.today ? range.end : ctx.today),
                    received: days.reduce((s, d) => s + d.received, 0),
                    days_paid: days.filter((d) => d.received > 0).length,
                    days_missed: days.filter((d) => ["shop_closed", "no_money"].includes(d.status) || (d.status === "pending" && d.date < ctx.today)).length,
                    still_owed_for_these_days: days.reduce((s, d) => s + d.outstanding, 0),
                    days: days.map((d) => ({ date: dayLabel(d.date), status: d.status, expected: d.expected, received: d.received, still_owed: d.outstanding })),
                }
            },
        }),
}
