export type ScanField = "name" | "account" | "scheme" | "amount" | "date" | "phone" | "rate"
export const SCAN_FIELDS: ScanField[] = ["name", "account", "scheme", "amount", "date", "phone", "rate"]

export type CheckReason = "accountDigits" | "accountDuplicate" | "accountRun" | "amountOdd" | "amountLarge"
export interface FieldCheck {
    field: ScanField
    reason: CheckReason
}

/** How far apart two account numbers can be and still count as the same run down the page. */
const RUN_GAP = 20

const DEVANAGARI_ZERO = 0x0966

export function asciiDigits(s: string): string {
    return s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - DEVANAGARI_ZERO))
}

export function normAccount(s: string): string {
    return asciiDigits(s).replace(/[\s.\-_/]/g, "")
}

function oneDigitApart(a: number, b: number): boolean {
    const x = String(a)
    const y = String(b)
    if (x.length !== y.length) return false
    let diff = 0
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) diff++
    return diff === 1
}

function median(xs: number[]): number {
    if (xs.length === 0) return 0
    const s = [...xs].sort((a, b) => a - b)
    const mid = Math.floor(s.length / 2)
    return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

/**
 * Checks the code makes on top of the model's own doubts, per row: an account number that is not 6 digits,
 * the same account twice, an account that breaks a rising run (the numbers usually go up one by one down
 * the page), an amount that is not a multiple of 10, or far above the others. Runs on his edits as he types.
 */
export function checkScanRows(kind: "customers" | "collections" | "loans", rows: { account: string; amount: string }[]): FieldCheck[][] {
    const out: FieldCheck[][] = rows.map(() => [])

    if (kind === "customers") {
        const accts = rows.map((r) => normAccount(r.account))
        const nums = accts.map((a) => (/^\d{6}$/.test(a) ? Number(a) : null))
        const seen = new Map<string, number>()
        for (const a of accts) if (a) seen.set(a, (seen.get(a) ?? 0) + 1)
        const valid = nums.flatMap((n, i) => (n === null ? [] : [i]))

        accts.forEach((a, i) => {
            if (!a) return
            if (nums[i] === null) out[i]!.push({ field: "account", reason: "accountDigits" })
            else if ((seen.get(a) ?? 0) > 1) out[i]!.push({ field: "account", reason: "accountDuplicate" })
        })

        valid.forEach((i, k) => {
            const v = nums[i]!
            if ((seen.get(accts[i]!) ?? 0) > 1) return
            const at = (j: number) => (j >= 0 && j < valid.length ? nums[valid[j]!]! : null)
            // Fits if one of the two rows before (or after) is just below (or above) it.
            const fits = (j: number, step: number) => {
                const w = at(j)
                return w !== null && Math.sign(step) * (w - v) > 0 && Math.abs(v - w) <= RUN_GAP * Math.abs(step)
            }
            const fitsBefore = fits(k - 1, -1) || fits(k - 2, -2)
            const fitsAfter = fits(k + 1, 1) || fits(k + 2, 2)
            const p = at(k - 1)
            const n = at(k + 1)
            const near = (from: number, to: number) => {
                for (let w = from; w <= to; w++) if (oneDigitApart(v, w)) return true
                return false
            }
            // Between two rows that run on, but not in between them.
            const sandwiched = p !== null && n !== null && n > p && n - p <= RUN_GAP * 2 && !(p < v && v < n)
            // Fits no run, yet one misread digit away from the run beside it (his १ read as 9, say).
            const stray =
                !fitsBefore && !fitsAfter && ((p !== null && near(p + 1, p + RUN_GAP)) || (n !== null && near(n - RUN_GAP, n - 1)))
            // Ends (or starts) a run one digit short of joining the next one: 153056..153059 then 153100.
            const shortJoin = (fitsBefore && !fitsAfter && n !== null && n > v && near(n - 3, n - 1)) || (fitsAfter && !fitsBefore && p !== null && p < v && near(p + 1, p + 3))
            if (sandwiched || stray || shortJoin) out[i]!.push({ field: "account", reason: "accountRun" })
        })
    }

    const amounts = rows.map((r) => Number(asciiDigits(r.amount).replace(/[^\d.]/g, "")) || 0)
    const typical = median(amounts.filter((a) => a > 0))
    amounts.forEach((a, i) => {
        if (a <= 0) return
        if (a % 10 !== 0) out[i]!.push({ field: "amount", reason: "amountOdd" })
        else if (kind !== "loans" && a > Math.max(1000, typical * 5)) out[i]!.push({ field: "amount", reason: "amountLarge" })
    })
    return out
}
