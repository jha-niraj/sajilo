import { describe, expect, it } from "vitest"
import { checkScanRows, normAccount } from "./checks"

const page = (accounts: string[], amounts: string[] = accounts.map(() => "100")) => accounts.map((account, i) => ({ account, amount: amounts[i]! }))
const reasons = (r: ReturnType<typeof checkScanRows>) => r.map((xs) => xs.map((x) => x.reason))

describe("checkScanRows", () => {
    it("passes his real page, with the jumps between runs", () => {
        const accts = ["150234", "150237", "150238", "153096", "153097", "153098", "153099", "153100", "153101", "153921", "153922", "153923", "153924", "153925", "154872", "154873"]
        expect(reasons(checkScanRows("customers", page(accts))).flat()).toEqual([])
    })

    it("reads Devanagari digits", () => {
        expect(normAccount("१५०२३४")).toBe("150234")
        expect(reasons(checkScanRows("customers", page(["१५०२३४", "150235"])))).toEqual([[], []])
    })

    it("flags an account that is not 6 digits", () => {
        expect(reasons(checkScanRows("customers", page(["15023", "150235", ""])))).toEqual([["accountDigits"], [], []])
    })

    it("flags the same account twice", () => {
        expect(reasons(checkScanRows("customers", page(["150234", "150234", "150236"])))).toEqual([["accountDuplicate"], ["accountDuplicate"], []])
    })

    it("flags a break in a rising run, not its neighbours", () => {
        const r = reasons(checkScanRows("customers", page(["153096", "153097", "153055", "153099", "153100"])))
        expect(r).toEqual([[], [], ["accountRun"], [], []])
    })

    it("flags a misread first row before a run", () => {
        expect(reasons(checkScanRows("customers", page(["950234", "150237", "150238"])))).toEqual([["accountRun"], [], []])
    })

    it("does not flag the first row of a new run when the next row is misread", () => {
        const r = reasons(checkScanRows("customers", page(["153100", "153101", "153921", "153529", "153923", "153924"])))
        expect(r).toEqual([[], [], [], ["accountRun"], [], []])
    })

    it("flags a run that is one digit short of joining the next", () => {
        const r = reasons(checkScanRows("customers", page(["153056", "153057", "153058", "153059", "153100", "153101"])))
        expect(r).toEqual([[], [], [], ["accountRun"], [], []])
    })

    it("stays quiet on a sparse page like the bank form", () => {
        const accts = ["103619", "104507", "104512", "107408", "110006", "110445", "111088", "111089", "111229", "111501", "112006", "113501", "113945", "113946"]
        expect(reasons(checkScanRows("customers", page(accts))).flat()).toEqual([])
    })

    it("flags odd and unusually large amounts", () => {
        const r = reasons(checkScanRows("customers", page(["", "", "", "", ""], ["100", "105", "900", "5000", "200"])))
        expect(r).toEqual([[], ["amountOdd"], [], ["amountLarge"], []])
    })

    it("leaves big loan amounts alone", () => {
        expect(reasons(checkScanRows("loans", page(["", ""], ["50000", "200"])))).toEqual([[], []])
    })
})
