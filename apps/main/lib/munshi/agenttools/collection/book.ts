import "server-only"
import { db, and, eq, gte, lte, inArray } from "@repo/db"
import { collectionEntry } from "@repo/db/schema"
import { adToBs, addAdDays, diffAdDays, formatBs, WEEKDAYS_EN, adDayOfWeek } from "@repo/calendar"
import { buildLedger, type CustomerLedger } from "@/lib/money/ledger"
import { entriesUpTo, getDaySnapshot } from "@/lib/collection/server"
import { activeCustomers } from "../resolve"
import type { MunshiToolContext } from "../types"

type Entry = Awaited<ReturnType<typeof entriesUpTo>>[number]

export interface BookRow {
    c: Awaited<ReturnType<typeof activeCustomers>>[number]
    /** place on the route, 1 = first */
    position: number
    entries: Entry[]
    ledger: CustomerLedger
    today: Entry | undefined
}

/** Today's snapshot (fills missing rows), every active customer in route order and their ledgers. */
export async function collectionBook(ctx: Pick<MunshiToolContext, "collectorId" | "today">) {
    const [snap, active] = await Promise.all([getDaySnapshot(ctx.collectorId, ctx.today), activeCustomers(ctx)])
    const customers = active.filter((c) => c.startDate <= ctx.today)
    const entries = await entriesUpTo(
        customers.map((c) => c.id),
        ctx.today,
    )
    const by = new Map<string, Entry[]>()
    for (const e of entries) by.set(e.customerId, [...(by.get(e.customerId) ?? []), e])
    const rows: BookRow[] = customers.map((c, i) => {
        const list = by.get(c.id) ?? []
        return { c, position: i + 1, entries: list, ledger: buildLedger(list, ctx.today), today: list.find((e) => e.date === ctx.today) }
    })
    return { snap, rows }
}

/** Still to visit today: not marked, not a holiday. */
export const isOpen = (r: BookRow) => !r.today || r.today.status === "pending"

export const owedBefore = (r: BookRow) => ({ owes_from_missed_days: r.ledger.arrears, missed_days: r.ledger.arrearsDays })

export function todayLabel(r: BookRow): string {
    const e = r.today
    if (!e || e.status === "pending") return "not yet"
    if (e.status === "paid") return `paid Rs ${e.amountReceived}`
    return e.status.replace("_", " ")
}

/** "Mangsir 13, 2083 (Sat)" */
export const dayLabel = (ad: string) => `${formatBs(adToBs(ad), "en")} (${WEEKDAYS_EN[adDayOfWeek(ad)]})`

export function lastPaid(r: BookRow, today: string) {
    const last = r.entries.filter((e) => e.amountReceived > 0).sort((a, b) => (a.date < b.date ? 1 : -1))[0]
    return last ? { on: dayLabel(last.date), amount: last.amountReceived, days_ago: diffAdDays(last.date, today) } : null
}

/** Every entry of his between two AD dates (inclusive), any status. */
export async function entriesBetween(ctx: Pick<MunshiToolContext, "collectorId">, from: string, to: string) {
    return db
        .select()
        .from(collectionEntry)
        .where(and(eq(collectionEntry.collectorId, ctx.collectorId), gte(collectionEntry.date, from), lte(collectionEntry.date, to)))
}

export async function entriesFor(ids: string[], from: string, to: string) {
    if (!ids.length) return []
    return db
        .select()
        .from(collectionEntry)
        .where(and(inArray(collectionEntry.customerId, ids), gte(collectionEntry.date, from), lte(collectionEntry.date, to)))
}

export const daysBack = (today: string, n: number) => addAdDays(today, -n)
