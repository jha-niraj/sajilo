"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "@/components/app-link"
import { toast } from "sonner"
import { Ban, Check, CheckCircle2, ChevronRight, Lock, LockOpen, Store } from "lucide-react"
import { cn } from "@repo/ui/lib/utils"
import { Skeleton } from "@repo/ui/components/ui/skeleton"
import { PageTop } from "@/components/shell/page-top"
import { ScrollArea } from "@repo/ui/components/ui/scroll-area"
import { Keypad } from "@/components/keypad"
import { useI18n } from "@/lib/i18n"
import { isOnline, queueOp } from "@/lib/offline/sync"
import { fetchCashDay } from "@/actions/cash-difference.action"
import type { CashDiffRow } from "@/lib/collection/cash-differences"
import type { EntryStatus } from "@/lib/collection/types"
import { RowSheet } from "./row-sheet"
import { useDay, useNepalToday, type DayRow } from "./use-day"

const ISO = /^\d{4}-\d{2}-\d{2}$/

/** Today, or any past day with ?date=YYYY-MM-DD (from Month's days and Cash differences). Future dates fall back to today. */
export function FinishClient() {
    const params = useSearchParams()
    const today = useNepalToday()
    const asked = params.get("date")
    const day = asked && ISO.test(asked) && asked < today ? asked : today
    const from = params.get("from")
    return <FinishDay key={day} day={day} isPast={day < today} from={from} />
}

function FinishDay({ day, isPast, from }: { day: string; isPast: boolean; from: string | null }) {
    const { t, money, num, date: fmtDate, weekday } = useI18n()
    const router = useRouter()
    const { snapshot, rows, totals, loading, failed, mark } = useDay(day)
    const [cash, setCash] = useState("")
    const [busy, setBusy] = useState(false)
    const [showAll, setShowAll] = useState(isPast)
    const [sheet, setSheet] = useState<{ row: DayRow; seq: number } | null>(null)
    const [sheetOpen, setSheetOpen] = useState(false)
    const [cashRow, setCashRow] = useState<CashDiffRow | null>(null)

    const backHref = from === "cash" ? "/cash-differences" : from === "month" ? "/month" : "/today"
    const locked = Boolean(snapshot?.lockedAt)

    // Settlements live on the server only; offline they count as none until the page is back online.
    useEffect(() => {
        if (!isOnline()) return
        let live = true
        fetchCashDay(day)
            .then((r) => live && setCashRow(r))
            .catch(() => {})
        return () => {
            live = false
        }
    }, [day, locked])

    const pending = rows.filter((r) => r.status === "pending")
    const marked = rows.filter((r) => r.status !== "pending" && r.status !== "holiday")
    const settled = cashRow?.settled ?? 0
    const counted = cash === "" ? null : Number(cash)
    const shown = counted ?? snapshot?.countedCash ?? null
    const diff = shown === null ? null : shown + settled - totals.collected

    const onKey = (k: string) => {
        if (k === "del") return setCash((c) => c.slice(0, -1))
        setCash((c) => (c + k).replace(/^0+(?=\d)/, "").slice(0, 8))
    }

    const diffWords = (d: number) => (d < 0 ? t("savedShort", { amount: money(-d) }) : t("savedExtra", { amount: money(d) }))

    const lock = async () => {
        setBusy(true)
        try {
            const { synced } = await queueOp({ kind: "closeDay", date: day, countedCash: shown }, { wait: 5000 })
            if (diff !== null && diff !== 0) {
                // Stay here: the result and the way to settle it are on this screen.
                toast(diffWords(diff), { duration: 6000 })
                if (!synced) toast(t("savedOffline"))
                setCash("")
                return
            }
            toast.success(synced ? t("dayClosedMsg") : t("savedOffline"))
            router.push(backHref)
        } catch {
            toast.error(t("somethingWrong"))
        } finally {
            setBusy(false)
        }
    }

    const unlock = async () => {
        setBusy(true)
        try {
            const { synced } = await queueOp({ kind: "reopenDay", date: day }, { wait: 5000 })
            if (!synced) toast(t("savedOffline"))
        } finally {
            setBusy(false)
        }
    }

    const openRow = (row: DayRow) => {
        if (locked) return void toast(t("reopenToFix"))
        setSheet({ row, seq: Date.now() })
        setSheetOpen(true)
    }

    const setStatus = (row: DayRow, status: EntryStatus, amount: number) => void mark(row.customer.id, status, amount)

    const header = (
        <PageTop title={isPast ? t("finishPastTitle") : t("finishTitle")} subtitle={`${weekday(day)}, ${fmtDate(day, true)}`} backHref={backHref} />
    )

    if (!snapshot) {
        return (
            <>
                {header}
                <div className="space-y-4 px-4 pt-4">
                    {loading || !failed ? (
                        <>
                            <Skeleton className="h-36 rounded-[24px] bg-paper-2" />
                            <Skeleton className="h-24 rounded-[24px] bg-paper-2" delay={0.05} />
                        </>
                    ) : (
                        <p className="rounded-2xl bg-miss-soft p-4 text-center text-[15px] text-miss">
                            {isPast && !isOnline() ? t("pastDayOffline") : t("somethingWrong")}
                        </p>
                    )}
                </div>
            </>
        )
    }

    return (
        <>
            {header}

            <div className="space-y-4 px-4 pt-4">
                {isPast && <p className="rounded-2xl bg-late-soft px-4 py-3 text-[14px] font-medium text-late">{t("finishPastNote")}</p>}

                {rows.length === 0 ? (
                    <p className="rounded-[24px] bg-card p-4 text-center text-[15px] text-ink-2 ring-1 ring-line">{t("noRouteThatDay")}</p>
                ) : (
                    <>
                        <section className="rounded-[24px] bg-card p-4 ring-1 ring-line">
                            {pending.length === 0 ? (
                                <p className="flex items-center gap-2 text-[15px] font-semibold text-paid">
                                    <CheckCircle2 className="h-6 w-6" /> {t("allMarked")}
                                </p>
                            ) : (
                                <>
                                    <p className="text-[15px] font-semibold text-ink">
                                        {t("notMarked")} · {num(pending.length)}
                                    </p>
                                    <ScrollArea orientation="vertical" className="mt-2" viewportClassName="max-h-[248px]">
                                        <ul className="divide-y divide-line pr-2">
                                            {pending.map((r) => (
                                                <li key={r.customer.id} className="flex items-center gap-2 py-2.5">
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-[15px] font-medium text-ink">{r.customer.name}</span>
                                                        <span className="block text-[12px] text-ink-3 tabular">{money(r.view.expected)}</span>
                                                    </span>
                                                    <IconBtn
                                                        label={t("received")}
                                                        tone="paid"
                                                        disabled={locked}
                                                        onClick={() => void mark(r.customer.id, "paid", r.view.expected)}
                                                    >
                                                        <Check className="h-5 w-5" strokeWidth={3} />
                                                    </IconBtn>
                                                    <IconBtn
                                                        label={t("shopClosed")}
                                                        tone="miss"
                                                        disabled={locked}
                                                        onClick={() => void mark(r.customer.id, "shop_closed", 0)}
                                                    >
                                                        <Store className="h-5 w-5" />
                                                    </IconBtn>
                                                    <IconBtn
                                                        label={t("noMoney")}
                                                        tone="miss"
                                                        disabled={locked}
                                                        onClick={() => void mark(r.customer.id, "no_money", 0)}
                                                    >
                                                        <Ban className="h-5 w-5" />
                                                    </IconBtn>
                                                </li>
                                            ))}
                                        </ul>
                                    </ScrollArea>
                                    {!locked && (
                                        <button
                                            type="button"
                                            onClick={() => pending.forEach((r) => void mark(r.customer.id, "no_money", 0))}
                                            className="mt-3 w-full rounded-2xl bg-miss-soft py-3 text-[15px] font-semibold text-miss"
                                        >
                                            {t("markRestAsMissed")}
                                        </button>
                                    )}
                                </>
                            )}
                        </section>

                        {marked.length > 0 && (
                            <section className="rounded-[24px] bg-card p-4 ring-1 ring-line">
                                <div className="flex items-center justify-between gap-3">
                                    <p className="min-w-0 text-[15px] font-semibold text-ink">{t("dayEntries", { count: num(marked.length) })}</p>
                                    <button
                                        type="button"
                                        onClick={() => setShowAll((v) => !v)}
                                        className="shrink-0 rounded-full bg-paper-2 px-3 py-1.5 text-[13px] font-semibold text-ink-2"
                                    >
                                        {showAll ? t("hideList") : t("showList")}
                                    </button>
                                </div>
                                {showAll && (
                                    <ScrollArea orientation="vertical" className="mt-2" viewportClassName="max-h-[320px]">
                                        <ul className="divide-y divide-line pr-2">
                                            {marked.map((r) => (
                                                <li key={r.customer.id}>
                                                    <button type="button" onClick={() => openRow(r)} className="flex w-full items-center gap-2 py-2.5 text-left active:bg-paper-2">
                                                        <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink">{r.customer.name}</span>
                                                        <span className={cn("shrink-0 text-[15px] font-semibold tabular", r.status === "paid" ? "text-ink" : "text-miss")}>
                                                            {r.status === "paid" ? money(r.view.received) : r.status === "shop_closed" ? t("shopClosed") : t("noMoney")}
                                                        </span>
                                                        <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" />
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    </ScrollArea>
                                )}
                            </section>
                        )}

                        <section className="rounded-[24px] bg-card p-4 ring-1 ring-line">
                            <div className="flex items-center justify-between text-[16px] text-ink-2">
                                <span>{t("appSays")}</span>
                                <span className="text-[19px] font-semibold text-ink tabular">{money(totals.collected)}</span>
                            </div>
                            <div className="mt-3">
                                <p className="text-[16px] text-ink-2">{t("countedCash")}</p>
                                <p className={cn("text-[30px] font-semibold leading-tight tabular", shown !== null ? "text-ink" : "text-ink-3/40")}>{money(shown ?? 0)}</p>
                            </div>
                            {settled !== 0 && <p className="mt-1 text-[14px] text-ink-2 tabular">{t("settledEarlier", { amount: money(settled) })}</p>}
                            <p
                                className={cn(
                                    "mt-2 flex min-h-12 items-center justify-center rounded-2xl px-4 py-2 text-center text-[16px] font-semibold",
                                    diff === null ? "bg-paper-2 text-[14px] font-medium text-ink-3" : diff === 0 ? "bg-paid-soft text-paid" : "bg-flag-soft text-[#8a5a08]",
                                )}
                            >
                                {diff === null
                                    ? t("countHint")
                                    : diff === 0
                                      ? `✓ ${t("matched")}`
                                      : locked
                                        ? diffWords(diff)
                                        : diff < 0
                                          ? t("short", { amount: money(-diff) })
                                          : t("over", { amount: money(diff) })}
                            </p>
                            {locked && diff !== null && diff !== 0 && (
                                <Link
                                    href={`/cash-differences?date=${day}`}
                                    className="mt-2 flex h-11 items-center justify-center gap-1 rounded-2xl bg-paper-2 text-[15px] font-semibold text-ink"
                                >
                                    {t("settleIt")} <ChevronRight className="h-4 w-4" />
                                </Link>
                            )}
                            {!locked && <Keypad className="mt-3" compact onKey={onKey} extraKey="00" />}
                        </section>

                        {locked ? (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={unlock}
                                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-paper-2 text-[16px] font-semibold text-ink disabled:opacity-50"
                            >
                                <LockOpen className="h-5 w-5" /> {t("unlockDay")}
                            </button>
                        ) : (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={lock}
                                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink text-[16px] font-semibold text-paper disabled:opacity-50"
                            >
                                <Lock className="h-5 w-5" /> {t("lockDay")}
                            </button>
                        )}
                    </>
                )}
            </div>

            {sheet && (
                <RowSheet
                    key={sheet.seq}
                    open={sheetOpen}
                    row={rows.find((r) => r.customer.id === sheet.row.customer.id) ?? sheet.row}
                    carry={snapshot.carry.find((c) => c.customerId === sheet.row.customer.id)}
                    locked={locked}
                    onClose={() => setSheetOpen(false)}
                    onMark={setStatus}
                />
            )}
        </>
    )
}

function IconBtn({
    children,
    label,
    tone,
    disabled,
    onClick,
}: {
    children: React.ReactNode
    label: string
    tone: "paid" | "miss"
    disabled?: boolean
    onClick: () => void
}) {
    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            disabled={disabled}
            onClick={onClick}
            className={cn(
                "flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-40",
                tone === "paid" ? "bg-paid-soft text-paid" : "bg-miss-soft text-miss",
            )}
        >
            {children}
        </button>
    )
}
