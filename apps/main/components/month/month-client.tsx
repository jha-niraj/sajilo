"use client"

import { useState, useTransition } from "react"
import Link from "@/components/app-link"
import { toast } from "sonner"
import { ChevronRight, FileSpreadsheet, Printer, Share2 } from "lucide-react"
import { cn } from "@repo/ui/lib/utils"
import { toCsv } from "@repo/core/csv"
import { downloadCsv } from "@repo/core/documents"
import { PageTop } from "@/components/shell/page-top"
import { useI18n } from "@/lib/i18n"
import { fetchMonthReport, type MonthReport } from "@/actions/report.action"
import { MonthPicker } from "./month-picker"
import { ExportSheet, type ExportIntent } from "./export-sheet"
import { ProgressiveList } from "@/components/progressive-list"
import { isOnline } from "@/lib/offline/network"

export function MonthClient({
    initial,
    max,
    deadlineSlot,
}: {
    initial: MonthReport
    max: { year: number; month: number }
    deadlineSlot?: React.ReactNode
}) {
    const { t, money, num, date, weekday, month: monthLabel, lang } = useI18n()
    const [report, setReport] = useState(initial)
    const [tab, setTab] = useState<"customers" | "days">("customers")
    const [pending, startTransition] = useTransition()
    const [exportFor, setExportFor] = useState<ExportIntent | null>(null)
    const [lastIntent, setLastIntent] = useState<ExportIntent>("pdf")
    const openExport = (i: ExportIntent) => {
        setLastIntent(i)
        setExportFor(i)
    }

    const change = (v: { year: number; month: number }) => {
        if (!isOnline()) return void toast(t("needsInternet"))
        startTransition(async () => {
            try {
                setReport(await fetchMonthReport(v.year, v.month))
            } catch {
                toast.error(t("somethingWrong"))
            }
        })
    }

    const title = monthLabel(report.year, report.month)
    const maxDay = Math.max(1, ...report.days.map((d) => d.total))
    // Days before the first collection (a new account, a new route) are empty rows, not information.
    const firstActive = report.days.findIndex((d) => d.total > 0 || d.people > 0)
    const shownDays = firstActive < 0 ? [] : report.days.slice(firstActive).reverse()
    const openCashDays = report.days.filter((d) => d.cashDiff).length

    const summaryText = () => {
        const lines = [
            `${t("appName")} - ${title}`,
            `${t("grandTotal")}: ${money(report.grandTotal)}`,
            "",
            ...report.customers
                .filter((c) => c.received > 0)
                .map((c, i) => `${num(i + 1)}. ${c.name}${c.bankAccountNo ? ` (${c.bankAccountNo})` : ""} - ${money(c.received)}`),
        ]
        return lines.join("\n")
    }

    const share = async () => {
        const text = summaryText()
        try {
            if (navigator.share) await navigator.share({ title, text })
            else {
                await navigator.clipboard.writeText(text)
                toast.success("Copied")
            }
        } catch {
            // share sheet dismissed
        }
    }

    const exportCsv = () => {
        const rows = report.customers.map((c, i) => ({ ...c, n: i + 1 }))
        const csv = toCsv(rows, [
            { header: "#", value: (r) => r.n },
            { header: lang === "ne" ? "नाम" : "Name", value: (r) => r.name },
            { header: lang === "ne" ? "खाता नं." : "Account No.", value: (r) => r.bankAccountNo },
            { header: lang === "ne" ? "दैनिक रकम" : "Daily amount", value: (r) => r.defaultAmount },
            { header: lang === "ne" ? "तिरेको दिन" : "Days paid", value: (r) => r.daysPaid },
            { header: lang === "ne" ? "यो महिना जम्मा" : "Collected this month", value: (r) => r.received },
            { header: lang === "ne" ? "बाँकी" : "Due now", value: (r) => r.dueNow },
        ])
        const total = `\r\n,,,,${lang === "ne" ? "जम्मा" : "Total"},${report.grandTotal},${report.totalDueNow}`
        downloadCsv(csv + total, `sajilo-${report.year}-${String(report.month).padStart(2, "0")}.csv`)
    }

    return (
        <>
            <PageTop title={t("monthTitle")} />
            {deadlineSlot}

            <div className="space-y-4 px-4 pt-4">
                <MonthPicker year={report.year} month={report.month} max={max} onChange={change} disabled={pending} />

                <section className={cn("rounded-[24px] bg-ink p-4 text-paper transition-opacity", pending && "opacity-60")}>
                    <p className="text-[13px] text-paper/70">
                        {t("grandTotal")} · {title}
                    </p>
                    <p className="mt-1 text-[26px] font-semibold leading-none tabular">{money(report.grandTotal)}</p>
                    {report.totalDueNow > 0 && (
                        <p className="mt-2.5 text-[13px] text-paper/80">
                            {t("totalDue")}: <span className="font-semibold tabular">{money(report.totalDueNow)}</span>
                        </p>
                    )}
                    <div className="mt-4 grid grid-cols-3 gap-2">
                        <button type="button" onClick={() => openExport("pdf")} className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-paper/10 text-[13px] font-semibold">
                            <Printer className="h-5 w-5" /> PDF
                        </button>
                        <button type="button" onClick={() => openExport("share")} className="flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-2xl bg-paper/10 text-[13px] font-semibold">
                            <Share2 className="h-5 w-5 shrink-0" /> <span className="truncate">{t("share")}</span>
                        </button>
                        <button type="button" onClick={() => openExport("csv")} className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-paper/10 text-[13px] font-semibold">
                            <FileSpreadsheet className="h-5 w-5" /> CSV
                        </button>
                    </div>
                </section>
                <ExportSheet
                    open={exportFor !== null}
                    onOpenChange={(o) => !o && setExportFor(null)}
                    report={report}
                    intent={lastIntent}
                    onRegisterCsv={exportCsv}
                    onShareSummary={share}
                />

                <div className="grid grid-cols-2 rounded-2xl bg-paper-2 p-1 text-[14px] font-semibold">
                    {(["customers", "days"] as const).map((k) => (
                        <button
                            key={k}
                            type="button"
                            onClick={() => setTab(k)}
                            className={cn("h-10 rounded-xl transition-colors", tab === k ? "bg-card text-ink shadow-sm" : "text-ink-3")}
                        >
                            {k === "customers" ? t("perCustomer") : t("perDay")}
                        </button>
                    ))}
                </div>

                {tab === "customers" ? (
                    <ProgressiveList
                        items={report.customers}
                        getKey={(c) => c.id}
                        resetKey={`${report.year}-${report.month}-c`}
                        className={cn(pending && "opacity-60")}
                        empty={<p className="px-4 py-8 text-center text-[14px] text-ink-3">-</p>}
                        render={(c, i) => (
                            <Link href={`/customers/${c.id}?y=${report.year}&m=${report.month}&from=month`} className="flex items-center gap-3 px-4 py-2.5 active:bg-paper-2">
                                <span className="w-6 text-[13px] text-ink-3 tabular">{num(i + 1)}</span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[15px] font-semibold text-ink">{c.name}</span>
                                    <span className="block text-[12px] text-ink-3">
                                        {c.bankAccountNo ? `${t("accountNo")} ${c.bankAccountNo} · ` : ""}
                                        {num(c.daysPaid)} {c.daysPaid === 1 ? t("day") : t("days")}
                                        {c.dueNow > 0 && <span className="text-late"> · {t("dueOldShort", { amount: money(c.dueNow) })}</span>}
                                    </span>
                                </span>
                                <span className="text-[15px] font-semibold text-ink tabular">{money(c.received)}</span>
                            </Link>
                        )}
                    />
                ) : (
                    <>
                    <Link
                        href="/cash-differences?from=month"
                        className="flex h-12 items-center justify-between gap-3 rounded-2xl bg-card px-4 text-[15px] font-semibold text-ink ring-1 ring-line active:bg-paper-2"
                    >
                        <span className="min-w-0 truncate">{t("cashDiffTitle")}</span>
                        <span className="flex shrink-0 items-center gap-1 text-[13px] font-medium text-ink-3">
                            {openCashDays > 0 && <span className="rounded-full bg-flag-soft px-2 py-0.5 text-[#8a5a08]">{t("cashDiffOpenDays", { count: num(openCashDays) })}</span>}
                            <ChevronRight className="h-4 w-4" />
                        </span>
                    </Link>
                    <ProgressiveList
                        items={shownDays}
                        getKey={(d) => d.date}
                        resetKey={`${report.year}-${report.month}-d`}
                        className={cn(pending && "opacity-60")}
                        empty={<p className="px-4 py-8 text-center text-[14px] text-ink-3">-</p>}
                        render={(d) => (
                            <Link href={`/today/finish?date=${d.date}&from=month`} className="block px-4 py-2.5 active:bg-paper-2">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="min-w-0 truncate text-[14px] text-ink">
                                        {date(d.date)} <span className="text-ink-3">· {weekday(d.date)}</span>
                                    </span>
                                    <span className="flex shrink-0 items-center gap-2">
                                        {d.cashDiff ? (
                                            <span className="rounded-full bg-flag-soft px-2 py-0.5 text-[11px] font-semibold text-[#8a5a08] tabular">
                                                {d.cashDiff < 0 ? t("short", { amount: money(-d.cashDiff) }) : t("over", { amount: money(d.cashDiff) })}
                                            </span>
                                        ) : null}
                                        <span className="text-[14px] font-semibold text-ink tabular">{money(d.total)}</span>
                                    </span>
                                </div>
                                <div className="mt-1.5 flex items-center gap-2">
                                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-2">
                                        <div className="h-full rounded-full bg-saffron/70" style={{ width: `${(d.total / maxDay) * 100}%` }} />
                                    </div>
                                    <span className="w-10 text-right text-[12px] text-ink-3 tabular">{num(d.people)}</span>
                                </div>
                            </Link>
                        )}
                    />
                    </>
                )}
            </div>
        </>
    )
}
