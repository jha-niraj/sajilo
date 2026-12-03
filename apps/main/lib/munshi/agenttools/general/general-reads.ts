import "server-only"
import { z } from "zod"
import { makeTool } from "@repo/ai/agent"
import { db, and, eq, gte, asc } from "@repo/db"
import { holiday } from "@repo/db/schema"
import { adDayOfWeek, addAdDays, addBsMonths, adToBs, bsMonthRange, bsToAd, diffAdDays, formatBs, WEEKDAYS_EN } from "@repo/calendar"
import { calculateLoan } from "@/lib/money/interest"
import { getSettings } from "@/lib/collection/server"
import { cashOnHand } from "@/lib/lending/server"
import { activeLoansNamed, bsArgToAd, bsDateArg } from "../resolve"
import { collectionBook, dayLabel, entriesBetween, isOpen } from "../collection/book"
import { rechargeBook } from "../recharge/recharge-reads"
import { POOLS, sumDays } from "@/lib/recharge/ledger"
import type { MunshiToolDef } from "../types"

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

export const getSummaryDef: MunshiToolDef = {
    name: "getSummary",
    capability: "the whole picture in one go: today, this month, dues, loans out, cash in hand, recharge stock and profit (for 'how is my business', 'give me a summary')",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description: "Everything at a glance for broad questions: today's collection and who is left, this month's total, dues from missed days, loans still out, cash that should be in hand, recharge stock and this month's recharge profit.",
            parameters: z.object({}),
            execute: async () => {
                const b = adToBs(ctx.today)
                const month = bsMonthRange(b.year, b.month)
                const [{ rows, snap }, inMonth, cash, loans, rc] = await Promise.all([
                    collectionBook(ctx),
                    entriesBetween(ctx, month.start, ctx.today),
                    cashOnHand(ctx.collectorId, ctx.today),
                    activeLoansNamed(ctx),
                    rechargeBook(ctx).catch(() => null),
                ])
                const open = rows.filter(isOpen)
                return {
                    today: {
                        date: dayLabel(ctx.today),
                        collected: rows.reduce((s, r) => s + (r.today?.amountReceived ?? 0), 0),
                        customers: rows.length,
                        left_to_visit: open.length,
                        next: open[0]?.c.name ?? null,
                        closed: Boolean(snap.lockedAt),
                    },
                    this_month_collected: inMonth.reduce((s, e) => s + e.amountReceived, 0),
                    dues_from_missed_days: rows.reduce((s, r) => s + r.ledger.arrears, 0),
                    loans: { active: loans.length, total_to_take_today: loans.reduce((s, l) => s + l.statement.total, 0) },
                    cash_should_have_this_month: cash.shouldHave,
                    recharge: rc
                        ? {
                              stock: Object.fromEntries(POOLS.map((p) => [p.replace(":", " "), rc.ledger.state[p].stock])),
                              month_profit: sumDays(rc.ledger.days, rc.range.start, rc.to).profit,
                              udharo_owed: rc.people.reduce((s, p) => s + Math.max(p.owed, 0), 0),
                          }
                        : null,
                }
            },
        }),
}

export const getBankDeadlineDef: MunshiToolDef = {
    name: "getBankDeadline",
    capability: "when this month's collection must be deposited at the bank, days left, and the month's total so far",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description: "The bank deposit deadline for the collection, how many days are left, and what has been collected this month so far.",
            parameters: z.object({}),
            // Reads by ctx.collectorId, not the session: the report action needs the request's cookies,
            // which a streamed chat turn may no longer have when the tool runs.
            execute: async () => {
                const b = adToBs(ctx.today)
                const range = bsMonthRange(b.year, b.month)
                const [s, inMonth] = await Promise.all([getSettings(ctx.collectorId), entriesBetween(ctx, range.start, range.end)])
                const deadlineIn = (year: number, month: number) => {
                    const days = bsMonthRange(year, month).days
                    return bsToAd({ year, month, day: s.bankDeadlineDay ? Math.min(s.bankDeadlineDay, days) : days })
                }
                let deadline = deadlineIn(b.year, b.month)
                if (deadline < ctx.today) deadline = b.month === 12 ? deadlineIn(b.year + 1, 1) : deadlineIn(b.year, b.month + 1)
                return {
                    deadline: dayLabel(deadline),
                    days_left: diffAdDays(ctx.today, deadline),
                    collected_this_month: inMonth.reduce((sum, e) => sum + e.amountReceived, 0),
                }
            },
        }),
}

export const getSettingsDef: MunshiToolDef = {
    name: "getSettings",
    capability: "his working days, upcoming holidays, bank deadline day and default loan interest rate",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description: "Working days of the week, holidays from today on, bank deadline day of the BS month, reminder days, default interest rate per 100 per month, and compounding.",
            parameters: z.object({}),
            execute: async () => {
                const [s, hs] = await Promise.all([
                    getSettings(ctx.collectorId),
                    db
                        .select({ date: holiday.date, label: holiday.label })
                        .from(holiday)
                        .where(and(eq(holiday.collectorId, ctx.collectorId), gte(holiday.date, ctx.today)))
                        .orderBy(asc(holiday.date))
                        .limit(10),
                ])
                return {
                    working_days: s.workingDays.map((d) => DAY_NAMES[d]),
                    days_off: DAY_NAMES.filter((_, i) => !s.workingDays.includes(i)),
                    upcoming_holidays: hs.map((h) => ({ date: dayLabel(h.date), label: h.label })),
                    bank_deadline_day: s.bankDeadlineDay ?? "last day of the month",
                    reminder_days_before: s.reminderDaysBefore,
                    default_rate_per_100_per_month: s.defaultRatePer100,
                    compounding: s.compoundingEnabled,
                }
            },
        }),
}

export const convertDateDef: MunshiToolDef = {
    name: "convertDate",
    capability: "Bikram Sambat and English dates: convert either way, the weekday, and how many days from today",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description: "Give a BS date, an English (AD) date as YYYY-MM-DD, or daysFromToday (negative = past). Returns both calendars, the weekday and the distance from today.",
            parameters: z.object({ bs: bsDateArg.optional(), ad: z.string().optional(), daysFromToday: z.number().optional() }),
            execute: async ({ bs, ad, daysFromToday }) => {
                let day: string | null = null
                if (bs) day = bsArgToAd(bs)
                else if (ad && /^\d{4}-\d{2}-\d{2}$/.test(ad)) day = ad
                else if (typeof daysFromToday === "number") day = addAdDays(ctx.today, Math.round(daysFromToday))
                if (!day) return { error: "need a BS date, an AD date (YYYY-MM-DD) or daysFromToday" }
                try {
                    const b = adToBs(day)
                    return { bs: formatBs(b, "en"), bs_numbers: `${b.year}-${b.month}-${b.day}`, ad: day, weekday: DAY_NAMES[adDayOfWeek(day)], days_from_today: diffAdDays(ctx.today, day) }
                } catch {
                    return { error: "that date is outside the calendar" }
                }
            },
        }),
}

export const calculateInterestDef: MunshiToolDef = {
    name: "calculateInterest",
    capability: "work out interest for any amount, rate and time without saving a loan ('if I lend 50,000 at 2 for 6 months')",
    isWrite: false,
    build: (ctx) =>
        makeTool({
            description:
                "Interest calculator (nothing is saved). Rate is rupees per 100 per month. Give either a start BS date (to today or to `until`), or months (+days) from today. " +
                "Uses his compounding setting unless compounding is given.",
            parameters: z.object({
                amount: z.number(),
                ratePer100: z.number().optional().describe("omit = his default rate"),
                from: bsDateArg.optional(),
                until: bsDateArg.optional(),
                months: z.number().optional(),
                days: z.number().optional(),
                compounding: z.boolean().optional(),
            }),
            execute: async ({ amount, ratePer100, from, until, months, days, compounding }) => {
                const s = await getSettings(ctx.collectorId)
                const rate = ratePer100 ?? s.defaultRatePer100
                let start = bsArgToAd(from) ?? ctx.today
                let end = bsArgToAd(until) ?? ctx.today
                if (!from && (months || days)) {
                    start = ctx.today
                    end = addAdDays(bsToAd(addBsMonths(adToBs(ctx.today), Math.round(months || 0))), Math.round(days || 0))
                }
                if (end < start) return { error: "the end is before the start" }
                const st = calculateLoan({ principal: amount, ratePer100: rate, startDate: start, compounding: compounding ?? s.compoundingEnabled, basis: s.interestBasis }, [], end)
                return {
                    amount,
                    rate_per_100_per_month: rate,
                    from: dayLabel(start),
                    to: `${formatBs(adToBs(end), "en")} (${WEEKDAYS_EN[adDayOfWeek(end)]})`,
                    time: `${st.elapsed.months} months ${st.elapsed.days} days`,
                    interest: st.interestDue,
                    total_to_take: st.total,
                    compounding: compounding ?? s.compoundingEnabled,
                }
            },
        }),
}
