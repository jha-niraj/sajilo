import { toNepaliDigits } from "@repo/calendar"
import { toAsciiDigits } from "@/lib/phone"

/** The bank's monthly deposit form: one row per account, the month's total in the last column. */

export type FormOrder = "account" | "route"
/** Nepali labels with Nepali digits, Nepali labels with English digits, or English throughout. */
export type FormLang = "ne" | "ne-latn" | "en"

export const ROWS_PER_PAGE = 25
export const NOTES_LEFT = [1000, 500, 100, 50] as const
export const NOTES_RIGHT = [20, 10, 5, 2] as const
export const NOTES = [...NOTES_LEFT, ...NOTES_RIGHT] as const

export interface FormCustomer {
    id: string
    name: string
    bankAccountNo: string | null
    schemeNo: string | null
    startDate: string
    received: number
}

export interface FormRow {
    id: string
    name: string
    scheme: string
    account: string
    /** null when nothing was paid that month: the cell stays blank */
    amount: number | null
}

/**
 * Who goes on the form and in what order. `customers` come in route order and are already limited
 * to the active ones plus anyone who paid that month; this drops anyone who starts after `monthEnd`.
 * By account no., numbers sort as numbers and accounts without a number go last, in route order.
 */
export function formRows(customers: FormCustomer[], order: FormOrder, monthEnd: string): FormRow[] {
    const rows = customers
        .filter((c) => c.startDate <= monthEnd || c.received > 0)
        .map((c) => ({
            id: c.id,
            name: c.name,
            scheme: c.schemeNo?.trim() ?? "",
            account: toAsciiDigits(c.bankAccountNo?.trim() ?? ""),
            amount: c.received > 0 ? c.received : null,
        }))
    if (order === "route") return rows
    const withNo = rows.filter((r) => r.account)
    const without = rows.filter((r) => !r.account)
    withNo.sort((a, b) => a.account.localeCompare(b.account, "en", { numeric: true }))
    return [...withNo, ...without]
}

export const formTotal = (rows: FormRow[]) => rows.reduce((s, r) => s + (r.amount ?? 0), 0)

/** Rows cut into pages of 25; an empty month is still one (blank) page. */
export function paginate<T>(rows: T[], size = ROWS_PER_PAGE): T[][] {
    if (rows.length === 0) return [[]]
    const pages: T[][] = []
    for (let i = 0; i < rows.length; i += size) pages.push(rows.slice(i, i + size))
    return pages
}

export type NoteCount = Partial<Record<(typeof NOTES)[number], number>>

export const notesTotal = (notes: NoteCount) => NOTES.reduce((s, n) => s + n * (notes[n] ?? 0), 0)

export const formDigits = (v: string | number, lang: FormLang) => (lang === "ne" ? toNepaliDigits(v) : toAsciiDigits(String(v)))

/** 2083/08/29, like he writes it on the form. */
export const formDate = (bs: { year: number; month: number; day: number }, lang: FormLang) =>
    formDigits(`${bs.year}/${String(bs.month).padStart(2, "0")}/${String(bs.day).padStart(2, "0")}`, lang)

export const FORM_LABELS = {
    ne: {
        collector: "संकलकको नाम",
        branch: "शाखा",
        code: "संकलकको कोड नं.",
        date: "मिति",
        name: "खाताधारीको नाम",
        scheme: "योजना",
        account: "खाता नं०",
        denomination: "मूल्य वर्ग",
        amount: "जम्मा रकम",
        total: "कुल जम्मा रकम",
        cash: "नगद विवरण",
        notesTotal: "जम्मा",
    },
    en: {
        collector: "Collector's name",
        branch: "Branch",
        code: "Collector code no.",
        date: "Date",
        name: "Account holder's name",
        scheme: "Scheme",
        account: "Account no.",
        denomination: "Denomination",
        amount: "Amount deposited",
        total: "Total amount",
        cash: "Cash details",
        notesTotal: "Total",
    },
} as const

export const formLabels = (lang: FormLang) => FORM_LABELS[lang === "en" ? "en" : "ne"]

/** The same columns, order and total as the printed form. Amounts stay plain digits so a spreadsheet can add them. */
export function formCsvRows(rows: FormRow[], lang: FormLang): { headers: string[]; body: (string | number)[][] } {
    const L = formLabels(lang)
    return {
        headers: [L.name, L.scheme, L.account, L.denomination, L.amount],
        body: [...rows.map((r) => [r.name, r.scheme, r.account, "", r.amount ?? ""]), [L.total, "", "", "", formTotal(rows)]],
    }
}
