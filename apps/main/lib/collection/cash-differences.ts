/**
 * Cash differences (plan/phase-7-father-feedback.md, B). A day he counted is open while
 * counted + settlements - collected is not zero. "Collected" is what the book says now, so fixing
 * an entry on that day changes or clears the difference by itself, with no settlement row.
 */

export type SettleHow = "found" | "own_pocket" | "other"

export interface CashSettlementRow {
    id: string
    date: string
    /** Signed rupees added to the counted cash: +50 = found / paid from his pocket */
    amount: number
    how: SettleHow
    note: string | null
}

export interface CountedDay {
    date: string
    counted: number
    locked: boolean
}

export interface CashDiffRow {
    date: string
    counted: number
    collected: number
    settled: number
    /** Negative = short, positive = extra */
    diff: number
    open: boolean
    locked: boolean
    settlements: CashSettlementRow[]
}

export type CashOp =
    | { kind: "cashSettle"; opId: string; createdAt?: number; id: string; date: string; amount: number; how: SettleHow; note: string | null }
    | { kind: "cashUnsettle"; opId: string; createdAt?: number; id: string; date: string }

export function dayDifference(counted: number, collected: number, settled: number): number {
    return counted + settled - collected
}

function toRow(day: CountedDay, collected: number, settlements: CashSettlementRow[]): CashDiffRow {
    const settled = settlements.reduce((s, x) => s + x.amount, 0)
    const diff = dayDifference(day.counted, collected, settled)
    return { date: day.date, counted: day.counted, collected, settled, diff, open: diff !== 0, locked: day.locked, settlements }
}

/**
 * Every counted day that ever had a difference, newest first. A day that matched and has no
 * settlement is left out; a day with settlements stays, even once a fixed entry made it match
 * (then the settlement shows as extra and can be undone).
 */
export function cashDifferences(days: CountedDay[], collectedByDate: Record<string, number>, settlements: CashSettlementRow[]): CashDiffRow[] {
    const byDate = new Map<string, CashSettlementRow[]>()
    for (const s of settlements) byDate.set(s.date, [...(byDate.get(s.date) ?? []), s])
    return days
        .map((d) => toRow(d, collectedByDate[d.date] ?? 0, byDate.get(d.date) ?? []))
        .filter((r) => r.counted !== r.collected || r.settlements.length > 0)
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

/** Unsent settle/undo taps laid over what the server sent; safe to apply twice. */
export function applyCashOps(rows: CashDiffRow[], ops: CashOp[]): CashDiffRow[] {
    if (ops.length === 0) return rows
    const sorted = [...ops].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))
    return rows.map((r) => {
        let list = r.settlements
        for (const op of sorted) {
            if (op.date !== r.date) continue
            if (op.kind === "cashSettle") {
                if (!list.some((s) => s.id === op.id)) list = [...list, { id: op.id, date: op.date, amount: op.amount, how: op.how, note: op.note }]
            } else {
                list = list.filter((s) => s.id !== op.id)
            }
        }
        if (list === r.settlements) return r
        return toRow({ date: r.date, counted: r.counted, locked: r.locked }, r.collected, list)
    })
}

/** What settles a row in full: the amount added to the counted cash. */
export function settleAmount(row: Pick<CashDiffRow, "diff">): number {
    return -row.diff
}

export function openTotals(rows: CashDiffRow[]): { short: number; extra: number; days: number } {
    let short = 0
    let extra = 0
    let days = 0
    for (const r of rows) {
        if (!r.open) continue
        days++
        if (r.diff < 0) short += -r.diff
        else extra += r.diff
    }
    return { short, extra, days }
}
