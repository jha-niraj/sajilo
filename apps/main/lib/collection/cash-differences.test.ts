import { describe, expect, it } from "vitest"
import { applyCashOps, cashDifferences, dayDifference, openTotals, settleAmount, type CashSettlementRow } from "./cash-differences"

const day = (date: string, counted: number, locked = true) => ({ date, counted, locked })

describe("dayDifference", () => {
    it("counted 2900 against 2950 collected is 50 short", () => {
        expect(dayDifference(2900, 2950, 0)).toBe(-50)
    })
    it("a settlement of +50 clears it", () => {
        expect(dayDifference(2900, 2950, 50)).toBe(0)
    })
    it("extra cash is positive", () => {
        expect(dayDifference(3000, 2950, 0)).toBe(50)
    })
})

describe("cashDifferences", () => {
    it("lists only days that differ or were settled, newest first", () => {
        const rows = cashDifferences(
            [day("2026-12-01", 2900), day("2026-12-02", 1000), day("2026-12-03", 500)],
            { "2026-12-01": 2950, "2026-12-02": 1000, "2026-12-03": 400 },
            [],
        )
        expect(rows.map((r) => [r.date, r.diff, r.open])).toEqual([
            ["2026-12-03", 100, true],
            ["2026-12-01", -50, true],
        ])
    })

    it("fixing an entry on that day clears the difference with no settlement", () => {
        const before = cashDifferences([day("2026-12-01", 2900)], { "2026-12-01": 2950 }, [])
        expect(before[0]!.diff).toBe(-50)
        // he had ticked 150 for someone who paid 100: the book now says 2900
        const after = cashDifferences([day("2026-12-01", 2900)], { "2026-12-01": 2900 }, [])
        expect(after).toEqual([])
    })

    it("a settled day stays in the list as settled", () => {
        const s: CashSettlementRow = { id: "s1", date: "2026-12-01", amount: 50, how: "found", note: null }
        const [row] = cashDifferences([day("2026-12-01", 2900)], { "2026-12-01": 2950 }, [s])
        expect(row).toMatchObject({ settled: 50, diff: 0, open: false })
    })

    it("a settlement made before an entry was fixed shows up as extra", () => {
        const s: CashSettlementRow = { id: "s1", date: "2026-12-01", amount: 50, how: "own_pocket", note: null }
        const [row] = cashDifferences([day("2026-12-01", 2900)], { "2026-12-01": 2900 }, [s])
        expect(row).toMatchObject({ diff: 50, open: true })
    })

    it("a day with no entries counts as zero collected", () => {
        const [row] = cashDifferences([day("2026-12-01", 100)], {}, [])
        expect(row!.diff).toBe(100)
    })
})

describe("applyCashOps", () => {
    const rows = cashDifferences([day("2026-12-01", 2900), day("2026-12-02", 1100)], { "2026-12-01": 2950, "2026-12-02": 1000 }, [])

    it("an unsent settle closes the row", () => {
        const out = applyCashOps(rows, [{ kind: "cashSettle", opId: "o1", id: "s1", date: "2026-12-01", amount: 50, how: "found", note: null }])
        expect(out.find((r) => r.date === "2026-12-01")).toMatchObject({ open: false, settled: 50 })
        expect(out.find((r) => r.date === "2026-12-02")).toBe(rows.find((r) => r.date === "2026-12-02"))
    })

    it("is safe when the server already has the settlement", () => {
        const s: CashSettlementRow = { id: "s1", date: "2026-12-01", amount: 50, how: "found", note: null }
        const server = cashDifferences([day("2026-12-01", 2900)], { "2026-12-01": 2950 }, [s])
        const out = applyCashOps(server, [{ kind: "cashSettle", opId: "o1", id: "s1", date: "2026-12-01", amount: 50, how: "found", note: null }])
        expect(out[0]!.settled).toBe(50)
    })

    it("settle then undo, in the order they were made", () => {
        const out = applyCashOps(rows, [
            { kind: "cashUnsettle", opId: "o2", createdAt: 2, id: "s1", date: "2026-12-01" },
            { kind: "cashSettle", opId: "o1", createdAt: 1, id: "s1", date: "2026-12-01", amount: 50, how: "found", note: null },
        ])
        expect(out.find((r) => r.date === "2026-12-01")).toMatchObject({ open: true, diff: -50, settlements: [] })
    })
})

describe("totals and amounts", () => {
    it("adds short and extra apart and counts open days", () => {
        const rows = cashDifferences(
            [day("2026-12-01", 2900), day("2026-12-02", 1100), day("2026-12-03", 450)],
            { "2026-12-01": 2950, "2026-12-02": 1000, "2026-12-03": 500 },
            [{ id: "s", date: "2026-12-03", amount: 50, how: "other", note: "gave back" }],
        )
        expect(openTotals(rows)).toEqual({ short: 50, extra: 100, days: 2 })
    })

    it("settling a short day adds the missing amount; an extra day takes it off", () => {
        expect(settleAmount({ diff: -50 })).toBe(50)
        expect(settleAmount({ diff: 100 })).toBe(-100)
    })
})
