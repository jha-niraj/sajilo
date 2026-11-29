import "server-only"
import { z } from "zod"
import { makeTool } from "@repo/ai/agent"
import { calculateLoan } from "@/lib/money/interest"
import { getSettings } from "@/lib/collection/server"
import { cashOnHand, listLoans } from "@/lib/lending/server"
import { activeLoansNamed, bsArgToAd, bsLabel, matchName, notFound } from "../resolve"
import type { MunshiToolDef } from "../types"

const bsDate = z.object({ year: z.number(), month: z.number().describe("1-12, Baishakh = 1"), day: z.number() })

export const getLoansDef: MunshiToolDef = {
    name: "getLoans",
    capability: "everyone he has lent money to: what each owes today, phone, return date, who is late; closed loans too when asked",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description: "All active loans (biggest to take first) with phone, given date, rate, interest so far, total to take today, return-by date, days left or overdue, and totals. includeClosed adds paid-off loans.",
            parameters: z.object({ includeClosed: z.boolean().optional() }),
            execute: async ({ includeClosed }) => {
                const loans = await listLoans(ctx.collectorId, ctx.today, includeClosed ? undefined : "active")
                const active = loans.filter((l) => l.status === "active")
                return {
                    active_loans: active.length,
                    total_given_still_out: active.reduce((s, l) => s + l.statement.principalLeft, 0),
                    total_to_take_today: active.reduce((s, l) => s + l.statement.total, 0),
                    overdue: active.filter((l) => l.dueInDays !== null && l.dueInDays < 0).map((l) => ({ name: l.borrowerName, days_late: -l.dueInDays! })),
                    loans: loans
                        .sort((a, z2) => z2.statement.total - a.statement.total)
                        .map((l) => ({
                            name: l.borrowerName,
                            phone: l.borrowerPhone,
                            status: l.status,
                            given: l.principal,
                            on: bsLabel(l.startDate),
                            rate_per_100_per_month: l.ratePer100,
                            interest_so_far: l.statement.interestDue,
                            total_to_take_today: l.status === "active" ? l.statement.total : 0,
                            return_by: l.dueDate ? bsLabel(l.dueDate) : null,
                            days_left: l.status === "active" ? l.dueInDays : null,
                            paid_back_so_far: l.statement.totalRepaid,
                        })),
                }
            },
        }),
}

export const getLoanDef: MunshiToolDef = {
    name: "getLoan",
    capability: "work out exactly how much to take from a borrower, today or on any date",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description: "One borrower's loan: amount given, time passed, interest, total to take - today or on a given BS date.",
            parameters: z.object({
                name: z.string().describe("Borrower name exactly as in the list"),
                on: bsDate.optional().describe("BS date to calculate for; omit for today"),
            }),
            execute: async ({ name, on }) => {
                const m = matchName(await activeLoansNamed(ctx), name)
                if (!m.hit) return notFound(m.candidates)
                const l = m.hit
                const asOf = bsArgToAd(on) ?? ctx.today
                const settings = await getSettings(ctx.collectorId)
                const s = calculateLoan(
                    { principal: l.principal, ratePer100: l.ratePer100, startDate: l.startDate, compounding: l.compounding, basis: settings.interestBasis },
                    l.repayments.map((r) => ({ date: r.date, amount: r.amount })),
                    asOf < l.startDate ? l.startDate : asOf,
                )
                return {
                    name: l.borrowerName,
                    phone: l.borrowerPhone,
                    note: l.note,
                    return_by: l.dueDate ? bsLabel(l.dueDate) : null,
                    repayments: l.repayments.map((r) => `${bsLabel(r.date)}: Rs ${r.amount}`),
                    given: l.principal,
                    given_on: bsLabel(l.startDate),
                    rate_per_100_per_month: l.ratePer100,
                    as_of: bsLabel(asOf),
                    time: `${s.elapsed.months} months ${s.elapsed.days} days`,
                    loan_left: s.principalLeft,
                    interest: s.interestDue,
                    total_to_take: s.total,
                }
            },
        }),
}

export const getCashInHandDef: MunshiToolDef = {
    name: "getCashInHand",
    capability: "cash that should be in hand this month after lending and repayments",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description: "This month: collected, lent out, returned, cash that should be in hand, and money still out on loans.",
            parameters: z.object({}),
            execute: async () => cashOnHand(ctx.collectorId, ctx.today),
        }),
}
