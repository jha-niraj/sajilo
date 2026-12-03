import "server-only"
import { db, and, eq, gte, lte, isNotNull, sql } from "@repo/db"
import { cashSettlement, collectionDay, collectionEntry } from "@repo/db/schema"
import { cashDifferences, type CashDiffRow } from "./cash-differences"

/** Counted days with what the book says for each (one wave: days + collected joined, settlements beside). */
export async function loadCashDifferences(collectorId: string, range?: { start: string; end: string }): Promise<CashDiffRow[]> {
    const dayWhere = and(
        eq(collectionDay.collectorId, collectorId),
        isNotNull(collectionDay.countedCash),
        range ? gte(collectionDay.date, range.start) : undefined,
        range ? lte(collectionDay.date, range.end) : undefined,
    )
    const [days, settlements] = await Promise.all([
        db
            .select({
                date: collectionDay.date,
                counted: collectionDay.countedCash,
                lockedAt: collectionDay.lockedAt,
                collected: sql<string>`coalesce(sum(${collectionEntry.amountReceived}), 0)`,
            })
            .from(collectionDay)
            .leftJoin(collectionEntry, and(eq(collectionEntry.collectorId, collectionDay.collectorId), eq(collectionEntry.date, collectionDay.date)))
            .where(dayWhere)
            .groupBy(collectionDay.date, collectionDay.countedCash, collectionDay.lockedAt),
        db
            .select({ id: cashSettlement.id, date: cashSettlement.date, amount: cashSettlement.amount, how: cashSettlement.how, note: cashSettlement.note })
            .from(cashSettlement)
            .where(
                and(
                    eq(cashSettlement.collectorId, collectorId),
                    range ? gte(cashSettlement.date, range.start) : undefined,
                    range ? lte(cashSettlement.date, range.end) : undefined,
                ),
            )
            .orderBy(cashSettlement.createdAt),
    ])
    const collected: Record<string, number> = {}
    for (const d of days) collected[d.date] = Number(d.collected)
    return cashDifferences(
        days.map((d) => ({ date: d.date, counted: d.counted ?? 0, locked: d.lockedAt !== null })),
        collected,
        settlements,
    )
}
