import "server-only"
import { z } from "zod"
import { makeTool } from "@repo/ai/agent"
import { adToBs, bsMonthRange } from "@repo/calendar"
import { computeTodayView } from "@/lib/collection/today-view"
import { customerRechargeOwed } from "@/lib/recharge/server"
import { allCustomers, bsLabel, matchName, notFound } from "../resolve"
import type { MunshiToolDef } from "../types"
import { collectionBook, dayLabel, isOpen, lastPaid, owedBefore, todayLabel } from "./book"

export const getTodayStatusDef: MunshiToolDef = {
    name: "getTodayStatus",
    capability: "today's collection: collected vs expected, the next shop to visit, who is left (route order, with amounts), who paid, who missed",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description:
                "Today's collection. next_to_visit = the FIRST customer in route order not marked yet (use it for 'who is first / next / where do I go now'). " +
                "not_yet is in route order with each one's daily amount and missed-day dues. Also who paid (amounts), who missed and why, totals, and whether the day is closed.",
            parameters: z.object({}),
            execute: async () => {
                const { snap, rows } = await collectionBook(ctx)
                const carryBy = new Map(snap.carry.map((c) => [c.customerId, c]))
                let collected = 0
                let expected = 0
                for (const r of rows) {
                    const v = computeTodayView(carryBy.get(r.c.id), r.today?.expectedAmount ?? r.c.defaultAmount, r.today?.status ?? "pending", r.today?.amountReceived ?? 0)
                    collected += v.received
                    expected += v.expected
                }
                const open = rows.filter(isOpen)
                const next = open[0]
                return {
                    date: dayLabel(ctx.today),
                    working_day: snap.isWorkingDay,
                    day_closed: snap.lockedAt ? { counted_cash: snap.countedCash } : false,
                    collected,
                    expected_with_old_dues: expected,
                    customers: rows.length,
                    next_to_visit: next ? { position: next.position, name: next.c.name, daily: next.c.defaultAmount, ...owedBefore(next) } : "everyone is done",
                    not_yet: open.map((r) => ({ position: r.position, name: r.c.name, daily: r.c.defaultAmount, ...owedBefore(r) })),
                    still_to_collect_today: open.reduce((s, r) => s + r.c.defaultAmount, 0),
                    paid: rows.filter((r) => r.today?.status === "paid").map((r) => ({ name: r.c.name, amount: r.today!.amountReceived })),
                    missed: rows.filter((r) => r.today && ["shop_closed", "no_money"].includes(r.today.status)).map((r) => ({ name: r.c.name, why: r.today!.status.replace("_", " ") })),
                    holiday: rows.some((r) => r.today?.status === "holiday"),
                }
            },
        }),
}

export const getRouteDef: MunshiToolDef = {
    name: "getRoute",
    capability: "his route: every customer in order with their place, daily amount and today's status; who comes after or before someone; first, last or Nth customer; how many customers",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description:
                "The route in order (position 1 = first shop). Give `after` or `before` a customer name to get the neighbour on the route and the next one still to visit after them; " +
                "give `position` for the Nth customer (-1 = last).",
            parameters: z.object({
                after: z.string().optional().describe("customer name"),
                before: z.string().optional().describe("customer name"),
                position: z.number().optional().describe("1 = first, -1 = last"),
            }),
            execute: async ({ after, before, position }) => {
                const { rows } = await collectionBook(ctx)
                const view = (r: (typeof rows)[number]) => ({ position: r.position, name: r.c.name, daily: r.c.defaultAmount, today: todayLabel(r), ...owedBefore(r) })
                const out: Record<string, unknown> = { customers: rows.length, daily_total: rows.reduce((s, r) => s + r.c.defaultAmount, 0) }
                for (const [key, name, dir] of [["after", after, 1], ["before", before, -1]] as const) {
                    if (!name) continue
                    const m = matchName(rows.map((r) => ({ ...r, name: r.c.name })), name)
                    if (!m.hit) return notFound(m.candidates)
                    const i = rows.findIndex((r) => r.c.id === m.hit!.c.id)
                    const n = rows[i + dir]
                    out[key] = { of: m.hit.c.name, is: n ? view(n) : dir > 0 ? "nobody, they are the last" : "nobody, they are the first" }
                    if (dir > 0) {
                        const nextOpen = rows.slice(i + 1).find(isOpen)
                        out.next_still_to_visit_after = nextOpen ? view(nextOpen) : "nobody left after them"
                    }
                }
                if (position) {
                    const r = position < 0 ? rows[rows.length + position] : rows[position - 1]
                    out.at_position = r ? view(r) : `there are only ${rows.length} customers`
                }
                out.route = rows.map(view)
                return out
            },
        }),
}

export const getCustomerDef: MunshiToolDef = {
    name: "getCustomer",
    capability: "everything about one customer: phone, account no, scheme no. (योजना), note, place on the route, daily amount, what they owe, missed days, advance, last payment, recharge udharo",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description: "One collection customer: phone, bank account, scheme no. (योजना), note, since when, route position, daily amount, owes now, missed days, advance, paid this month, today's status, last and recent payments, recharge udharo.",
            parameters: z.object({ name: z.string().describe("Customer name as in the customer list") }),
            execute: async ({ name }) => {
                const { rows } = await collectionBook(ctx)
                const m = matchName(rows.map((r) => ({ ...r, name: r.c.name })), name)
                if (!m.hit) return notFound(m.candidates)
                const r = m.hit
                const b = adToBs(ctx.today)
                const month = bsMonthRange(b.year, b.month)
                return {
                    name: r.c.name,
                    phone: r.c.phone ?? "not saved",
                    bank_account_no: r.c.bankAccountNo ?? "not saved",
                    scheme_no: r.c.schemeNo ?? "not saved",
                    note: r.c.note,
                    other_names: r.c.aliases,
                    customer_since: bsLabel(r.c.startDate),
                    route_position: `${r.position} of ${rows.length}`,
                    daily_amount: r.c.defaultAmount,
                    today: todayLabel(r),
                    owes_now_including_today: r.ledger.arrears + r.ledger.todayDue,
                    ...owedBefore(r),
                    advance: r.ledger.advance,
                    paid_this_month: r.entries.filter((e) => e.date >= month.start && e.date <= month.end).reduce((s, e) => s + e.amountReceived, 0),
                    paid_ever: r.ledger.totalReceived,
                    last_paid: lastPaid(r, ctx.today),
                    recent_payments: r.entries
                        .filter((e) => e.amountReceived > 0)
                        .sort((a, z2) => (a.date < z2.date ? 1 : -1))
                        .slice(0, 5)
                        .map((e) => `${dayLabel(e.date)}: Rs ${e.amountReceived}`),
                    recharge_udharo: await customerRechargeOwed(ctx.collectorId, r.c.id).catch(() => 0),
                }
            },
        }),
}

export const findCustomersDef: MunshiToolDef = {
    name: "findCustomers",
    capability: "find customers by part of a name, phone number digits, a word in their note, or daily amount (also stopped customers)",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description:
                "Search customers. `text` matches part of a name, other name, phone digits or note. Amount filters find who pays a given daily amount. " +
                "Stopped (inactive) customers are included and marked.",
            parameters: z.object({
                text: z.string().optional(),
                dailyAmount: z.number().optional(),
                minDaily: z.number().optional(),
                maxDaily: z.number().optional(),
                stoppedOnly: z.boolean().optional(),
            }),
            execute: async ({ text, dailyAmount, minDaily, maxDaily, stoppedOnly }) => {
                const all = await allCustomers(ctx)
                const q = text?.toLowerCase().trim()
                const digits = q?.replace(/\D/g, "")
                const hits = all.filter((c) => {
                    if (stoppedOnly && c.isActive) return false
                    if (dailyAmount && c.defaultAmount !== dailyAmount) return false
                    if (minDaily && c.defaultAmount < minDaily) return false
                    if (maxDaily && c.defaultAmount > maxDaily) return false
                    if (!q) return true
                    const hay = [c.name, ...(c.aliases ?? []), c.note ?? ""].join(" ").toLowerCase()
                    return hay.includes(q) || Boolean(digits && digits.length >= 3 && c.phone?.replace(/\D/g, "").includes(digits))
                })
                return {
                    found: hits.length,
                    customers: hits.slice(0, 30).map((c) => ({ name: c.name, phone: c.phone, daily: c.defaultAmount, note: c.note, stopped: !c.isActive })),
                }
            },
        }),
}
