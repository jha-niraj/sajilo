"use server"

import { z } from "zod"
import { db, and, eq } from "@repo/db"
import { cashSettlement } from "@repo/db/schema"
import { actionCollectorId } from "@/lib/session"
import { nepalToday } from "@/lib/today"
import { loadCashDifferences } from "@/lib/collection/cash-differences-server"
import type { CashDiffRow } from "@/lib/collection/cash-differences"

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const settleInput = z.object({
    id: z.string().min(8).max(64),
    opId: z.string().max(64).optional(),
    date: isoDate.refine((d) => d <= nepalToday(), "future date"),
    amount: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= 10_000_000),
    how: z.enum(["found", "own_pocket", "other"]),
    note: z.string().trim().max(300).nullable(),
})

export async function fetchCashDifferences(): Promise<CashDiffRow[]> {
    const collectorId = await actionCollectorId()
    return loadCashDifferences(collectorId)
}

/** One day's row (null when it was counted and matched with nothing settled). */
export async function fetchCashDay(date: string): Promise<CashDiffRow | null> {
    const collectorId = await actionCollectorId()
    const d = isoDate.parse(date)
    const rows = await loadCashDifferences(collectorId, { start: d, end: d })
    return rows[0] ?? null
}

/** Idempotent: the id is made on the phone, so a retried op inserts nothing new. */
export async function settleCashDifference(input: z.input<typeof settleInput>) {
    const collectorId = await actionCollectorId()
    const v = settleInput.parse(input)
    await db
        .insert(cashSettlement)
        .values({ id: v.id, collectorId, date: v.date, amount: v.amount, how: v.how, note: v.note || null, clientOpId: v.opId ?? null })
        .onConflictDoNothing({ target: cashSettlement.id })
    return { ok: true }
}

/** Undo a settlement; undoing one already gone changes nothing. */
export async function unsettleCashDifference(id: string) {
    const collectorId = await actionCollectorId()
    await db.delete(cashSettlement).where(and(eq(cashSettlement.collectorId, collectorId), eq(cashSettlement.id, z.string().min(1).max(64).parse(id))))
    return { ok: true }
}
