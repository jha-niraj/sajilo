"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { toast } from "sonner"
import { ChevronDown, Download, FileSpreadsheet, Printer, Share2 } from "lucide-react"
import { Input } from "@repo/ui/components/ui/input"
import { Spinner } from "@repo/ui/components/ui/spinner"
import { cn } from "@repo/ui/lib/utils"
import { adToBs, bsMonthName, bsMonthRange, bsToAd } from "@repo/calendar"
import { toCsvRows } from "@repo/core/csv"
import { downloadCsv } from "@repo/core/documents"
import Link from "@/components/app-link"
import { BottomSheet } from "@/components/bottom-sheet"
import { Choice } from "@/components/choice"
import { DateField } from "@/components/day-picker"
import { useI18n } from "@/lib/i18n"
import { toAsciiDigits } from "@/lib/phone"
import { downloadBlob, pagesPdf, sharePdf } from "@/lib/reports/pdf"
import { formCsvRows, formDate, formRows, formTotal, NOTES, notesTotal, paginate, type FormLang, type FormOrder, type NoteCount } from "@/lib/reports/bank-form"
import type { MonthReport } from "@/actions/report.action"
import { BankFormPages, PAGE_H, PAGE_W, type FormHeader } from "./bank-form"

export type ExportIntent = "pdf" | "share" | "csv"
type Kind = "bank" | "register"
interface Prefs {
    kind: Kind
    order: FormOrder
    lang: FormLang
}

const PREFS_KEY = "sajilo.monthExport"
const DEFAULT_PREFS: Prefs = { kind: "bank", order: "account", lang: "ne" }

function readPrefs(): Prefs {
    try {
        const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as Partial<Prefs> | null
        return {
            kind: p?.kind === "register" ? "register" : "bank",
            order: p?.order === "route" ? "route" : "account",
            lang: p?.lang === "en" || p?.lang === "ne-latn" ? p.lang : "ne",
        }
    } catch {
        return DEFAULT_PREFS
    }
}

const FORM_CSS = `
    .bf-table th, .bf-table td { border: 1px solid #000; padding: 0 4px; vertical-align: middle; }
    .bf-table th { text-align: center; }
    .bf-table { border-top: 0; }
    #bf-print-root .bf-offscreen { position: fixed; left: -10000px; top: 0; }
    @media print {
        @page { size: A4 portrait; margin: 0; }
        html, body { background: #fff !important; height: auto !important; overflow: visible !important; }
        body > *:not(#bf-print-root) { display: none !important; }
        #bf-print-root .bf-offscreen { position: static; }
        #bf-print-root .bf-page { width: 210mm !important; height: 296mm !important; overflow: hidden; break-after: page; }
        #bf-print-root .bf-page:last-child { break-after: auto; }
    }
`

/**
 * Before the month goes out: which form, in what order, in which digits, the date written on it and
 * an optional note count checked against the total. The bank form prints, downloads or shares as a
 * real PDF; the day register opens its own page.
 */
export function ExportSheet({
    open,
    onOpenChange,
    report,
    intent,
    onRegisterCsv,
    onShareSummary,
}: {
    open: boolean
    onOpenChange: (open: boolean) => void
    report: MonthReport
    intent: ExportIntent
    onRegisterCsv: () => void
    onShareSummary: () => void
}) {
    const { t, money } = useI18n()
    const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS)
    const [mitti, setMitti] = useState("")
    const [notesOpen, setNotesOpen] = useState(false)
    const [notes, setNotes] = useState<Partial<Record<number, string>>>({})
    const [busy, setBusy] = useState<null | "pdf" | "share">(null)
    const pageEls = useRef<(HTMLDivElement | null)[]>([])

    useEffect(() => setPrefs(readPrefs()), [])

    const deadlineDate = useMemo(() => {
        const days = bsMonthRange(report.year, report.month).days
        const day = report.bankForm.deadlineDay ? Math.min(report.bankForm.deadlineDay, days) : days
        return bsToAd({ year: report.year, month: report.month, day })
    }, [report.year, report.month, report.bankForm.deadlineDay])

    useEffect(() => {
        setMitti(deadlineDate)
        setNotes({})
    }, [deadlineDate])

    const update = (p: Partial<Prefs>) =>
        setPrefs((prev) => {
            const next = { ...prev, ...p }
            try {
                localStorage.setItem(PREFS_KEY, JSON.stringify(next))
            } catch {
                // private mode or full storage: the choice just is not remembered
            }
            return next
        })

    const rows = useMemo(() => formRows(report.customers, prefs.order, report.end), [report.customers, report.end, prefs.order])
    const pages = useMemo(() => paginate(rows), [rows])
    const total = formTotal(rows)
    const noteCount: NoteCount = useMemo(() => {
        const out: NoteCount = {}
        for (const n of NOTES) {
            const v = Number(notes[n] || 0)
            if (v > 0) out[n] = v
        }
        return out
    }, [notes])
    const counted = notesTotal(noteCount)
    const noAccount = rows.filter((r) => !r.account).length
    const header: FormHeader = {
        collector: report.collectorName,
        branch: report.bankForm.branch,
        code: report.bankForm.collectorCode,
        date: mitti ? formDate(adToBs(mitti), prefs.lang) : "",
    }
    const base = `sajilo-bank-form-${bsMonthName(report.month, "en").toLowerCase()}-${report.year}`
    const title = `${t("bfBankForm")} - ${bsMonthName(report.month, "en")} ${report.year}`

    const makePdf = async (kind: "pdf" | "share") => {
        if (busy) return
        const nodes = pageEls.current.slice(0, pages.length).filter((n): n is HTMLDivElement => !!n)
        if (nodes.length === 0) return
        setBusy(kind)
        const loading = toast.loading(t("rpMaking"))
        try {
            const blob = await pagesPdf(nodes)
            if (kind === "share" && (await sharePdf(blob, `${base}.pdf`, title))) return
            downloadBlob(blob, `${base}.pdf`)
        } catch (e) {
            console.error("[bank-form] pdf", e)
            toast.error(t("rpFailed"))
        } finally {
            toast.dismiss(loading)
            setBusy(null)
        }
    }

    const exportCsv = () => {
        const { headers, body } = formCsvRows(rows, prefs.lang)
        downloadCsv(toCsvRows(headers, body), `${base}.csv`)
    }

    const isBank = prefs.kind === "bank"
    const needSetup = isBank && !report.bankForm.branch && !report.bankForm.collectorCode

    return (
        <>
            <BottomSheet open={open} onOpenChange={onOpenChange} title={t("bfSheetTitle")}>
                <div className="space-y-4">
                    <Field label={t("bfWhich")}>
                        <Segmented
                            value={prefs.kind}
                            onChange={(kind) => update({ kind })}
                            options={[
                                { value: "bank", label: t("bfBankForm") },
                                { value: "register", label: t("bfRegister") },
                            ]}
                        />
                    </Field>

                    {isBank && (
                        <>
                            <Field label={t("bfOrder")}>
                                <Segmented
                                    value={prefs.order}
                                    onChange={(order) => update({ order })}
                                    options={[
                                        { value: "account", label: t("bfByAccount") },
                                        { value: "route", label: t("bfByRoute") },
                                    ]}
                                />
                                {prefs.order === "account" && noAccount > 0 && <p className="mt-1.5 text-[13px] text-ink-3">{t("bfNoAccount", { count: noAccount })}</p>}
                            </Field>

                            <div className="grid gap-3 sm:grid-cols-2">
                                <Field label={t("bfFormLang")}>
                                    <Choice
                                        value={prefs.lang}
                                        onChange={(v) => update({ lang: v as FormLang })}
                                        options={[
                                            { value: "ne", label: t("bfLangNe") },
                                            { value: "ne-latn", label: t("bfLangNeLatn") },
                                            { value: "en", label: t("bfLangEn") },
                                        ]}
                                    />
                                </Field>
                                <Field label={t("bfDate")}>
                                    <DateField value={mitti} onChange={setMitti} />
                                </Field>
                            </div>

                            {needSetup && (
                                <Link href="/settings" className="block rounded-xl bg-saffron-soft px-3 py-2.5 text-[14px] text-ink">
                                    {t("bfNeedSetup")}
                                </Link>
                            )}

                            <section className="rounded-2xl bg-card ring-1 ring-line">
                                <button
                                    type="button"
                                    onClick={() => setNotesOpen((v) => !v)}
                                    aria-expanded={notesOpen}
                                    className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left text-[15px] font-semibold text-ink"
                                >
                                    <span className="min-w-0">{t("bfCountNotes")}</span>
                                    <ChevronDown className={cn("h-5 w-5 shrink-0 text-ink-3 transition-transform", notesOpen && "rotate-180")} />
                                </button>
                                {notesOpen && (
                                    <div className="px-4 pb-4">
                                        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                                            {NOTES.map((n) => (
                                                <label key={n} className="flex min-w-0 items-center gap-2">
                                                    <span className="w-12 shrink-0 text-right text-[14px] text-ink-2 tabular">{n} x</span>
                                                    <Input
                                                        inputMode="numeric"
                                                        value={notes[n] ?? ""}
                                                        onChange={(e) => setNotes((prev) => ({ ...prev, [n]: toAsciiDigits(e.target.value).replace(/\D/g, "").slice(0, 5) }))}
                                                        className="h-11 min-w-0 rounded-xl border-line bg-paper text-[16px] text-ink tabular"
                                                    />
                                                </label>
                                            ))}
                                        </div>
                                        <div className="mt-3 space-y-1 text-[14px]">
                                            <p className="flex justify-between gap-3">
                                                <span className="text-ink-2">{t("bfNotesTotal")}</span>
                                                <b className="text-ink tabular">{money(counted)}</b>
                                            </p>
                                            <p className="flex justify-between gap-3">
                                                <span className="text-ink-2">{t("bfFormTotal")}</span>
                                                <b className="text-ink tabular">{money(total)}</b>
                                            </p>
                                            {counted > 0 && (
                                                <p className={cn("rounded-xl px-3 py-2 font-semibold", counted === total ? "bg-paid/10 text-paid" : "bg-miss/10 text-miss")}>
                                                    {counted === total
                                                        ? t("bfMatches")
                                                        : counted < total
                                                          ? t("bfShort", { amount: money(total - counted) })
                                                          : t("bfOver", { amount: money(counted - total) })}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </section>
                        </>
                    )}

                    {isBank ? (
                        <div className="grid grid-cols-4 gap-2">
                            <Action icon={Printer} label={t("rpPrint")} onClick={() => window.print()} />
                            <Action icon={Download} label="PDF" busy={busy === "pdf"} primary={intent === "pdf"} onClick={() => void makePdf("pdf")} />
                            <Action icon={Share2} label={t("rpShare")} busy={busy === "share"} primary={intent === "share"} onClick={() => void makePdf("share")} />
                            <Action icon={FileSpreadsheet} label="CSV" primary={intent === "csv"} onClick={exportCsv} />
                        </div>
                    ) : (
                        <div className="grid grid-cols-3 gap-2">
                            <Link
                                href={`/print/month?y=${report.year}&m=${report.month}`}
                                target="_blank"
                                className={cn(
                                    "flex h-16 flex-col items-center justify-center gap-1 rounded-2xl px-1 text-center text-[13px] font-semibold",
                                    intent === "pdf" ? "bg-ink text-paper" : "bg-card text-ink ring-1 ring-line",
                                )}
                            >
                                <Printer className="h-5 w-5" />
                                <span className="truncate">{t("bfOpenRegister")}</span>
                            </Link>
                            <Action icon={Share2} label={t("share")} primary={intent === "share"} onClick={onShareSummary} />
                            <Action icon={FileSpreadsheet} label="CSV" primary={intent === "csv"} onClick={onRegisterCsv} />
                        </div>
                    )}

                    {isBank && (
                        <div>
                            <p className="mb-2 flex items-baseline justify-between gap-3 text-[14px]">
                                <span className="font-semibold text-ink">{t("bfPreview")}</span>
                                <span className="text-ink-3">{t("bfPages", { pages: pages.length, rows: rows.length })}</span>
                            </p>
                            <style>{FORM_CSS}</style>
                            <Preview count={pages.length}>
                                <BankFormPages pages={pages} rows={rows} lang={prefs.lang} header={header} notes={noteCount} />
                            </Preview>
                        </div>
                    )}
                </div>
            </BottomSheet>

            {open &&
                isBank &&
                createPortal(
                    <div id="bf-print-root">
                        <style>{FORM_CSS}</style>
                        <div className="bf-offscreen" aria-hidden>
                            <BankFormPages
                                pages={pages}
                                rows={rows}
                                lang={prefs.lang}
                                header={header}
                                notes={noteCount}
                                pageRef={(i, el) => {
                                    pageEls.current[i] = el
                                }}
                            />
                        </div>
                    </div>,
                    document.body,
                )}
        </>
    )
}

const PREVIEW_GAP = 24

/** The A4 pages shrunk to the sheet's width, so a phone sees whole pages without sideways scrolling. */
function Preview({ count, children }: { count: number; children: React.ReactNode }) {
    const ref = useRef<HTMLDivElement>(null)
    const [w, setW] = useState(0)
    useEffect(() => {
        const el = ref.current
        if (!el) return
        const ro = new ResizeObserver(() => setW(el.clientWidth))
        ro.observe(el)
        setW(el.clientWidth)
        return () => ro.disconnect()
    }, [])
    const scale = w / PAGE_W
    return (
        <div
            ref={ref}
            className="w-full overflow-hidden rounded-lg bg-paper-2 ring-1 ring-line"
            style={{ height: (count * PAGE_H + (count - 1) * PREVIEW_GAP) * scale }}
        >
            {w > 0 && (
                <div className="origin-top-left [&>.bf-page+.bf-page]:mt-6" style={{ width: PAGE_W, transform: `scale(${scale})` }}>
                    {children}
                </div>
            )}
        </div>
    )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="min-w-0">
            <p className="mb-1.5 text-[14px] text-ink-2">{label}</p>
            {children}
        </div>
    )
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
    return (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-paper-2 p-1 text-[14px] font-semibold">
            {options.map((o) => (
                <button
                    key={o.value}
                    type="button"
                    aria-pressed={value === o.value}
                    onClick={() => onChange(o.value)}
                    className={cn("min-h-11 min-w-0 rounded-lg px-2 leading-tight transition-colors", value === o.value ? "bg-card text-ink shadow-sm" : "text-ink-3")}
                >
                    {o.label}
                </button>
            ))}
        </div>
    )
}

function Action({ icon: Icon, label, onClick, busy, primary }: { icon: typeof Printer; label: string; onClick: () => void; busy?: boolean; primary?: boolean }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={busy}
            className={cn(
                "flex h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1 text-[13px] font-semibold transition-colors",
                primary ? "bg-ink text-paper active:opacity-90" : "bg-card text-ink ring-1 ring-line active:bg-paper-2",
            )}
        >
            {busy ? <Spinner size={18} /> : <Icon className="h-5 w-5" />}
            <span className="max-w-full truncate">{label}</span>
        </button>
    )
}
