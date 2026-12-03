import { describe, expect, it } from "vitest"
import { formCsvRows, formDate, formRows, formTotal, notesTotal, paginate, type FormCustomer } from "./bank-form"

const c = (id: string, account: string | null, received: number, startDate = "2026-01-01"): FormCustomer => ({
    id,
    name: id,
    bankAccountNo: account,
    schemeNo: "78",
    startDate,
    received,
})

describe("bank form rows", () => {
    const route = [c("a", "११४०२२", 1000), c("b", null, 500), c("c", "103695", 0), c("d", "99", 300), c("e", "", 0)]

    it("sorts by account number as numbers, accounts without one last in route order", () => {
        expect(formRows(route, "account", "2026-12-31").map((r) => r.id)).toEqual(["d", "c", "a", "b", "e"])
    })

    it("keeps route order when asked", () => {
        expect(formRows(route, "route", "2026-12-31").map((r) => r.id)).toEqual(["a", "b", "c", "d", "e"])
    })

    it("leaves the amount blank when nothing was paid and reads Nepali digits in account numbers", () => {
        const rows = formRows(route, "account", "2026-12-31")
        expect(rows.find((r) => r.id === "c")!.amount).toBeNull()
        expect(rows.find((r) => r.id === "a")!.account).toBe("114022")
        expect(formTotal(rows)).toBe(1800)
    })

    it("drops a customer who starts after the month unless they paid in it", () => {
        const rows = formRows([c("x", "1", 0, "2027-02-01"), c("y", "2", 100, "2027-02-01")], "account", "2026-12-31")
        expect(rows.map((r) => r.id)).toEqual(["y"])
    })

    it("pages 25 rows at a time, an empty month is one page", () => {
        expect(paginate(Array.from({ length: 51 }, (_, i) => i)).map((p) => p.length)).toEqual([25, 25, 1])
        expect(paginate([])).toEqual([[]])
    })

    it("adds up the notes", () => {
        expect(notesTotal({ 1000: 3, 500: 1, 20: 2, 2: 1 })).toBe(3542)
    })

    it("writes the date like the form and the CSV with a total row", () => {
        expect(formDate({ year: 2083, month: 8, day: 29 }, "ne")).toBe("२०८३/०८/२९")
        expect(formDate({ year: 2083, month: 8, day: 29 }, "en")).toBe("2083/08/29")
        const csv = formCsvRows(formRows(route, "account", "2026-12-31"), "ne")
        expect(csv.headers[0]).toBe("खाताधारीको नाम")
        expect(csv.body.at(-1)).toEqual(["कुल जम्मा रकम", "", "", "", 1800])
        expect(csv.body[1]).toEqual(["c", "78", "103695", "", ""])
    })
})
