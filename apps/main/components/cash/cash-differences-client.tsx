"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { useLiveQuery } from "dexie-react-hooks"
import { toast } from "sonner"
import { CheckCircle2, ChevronRight, Lock, LockOpen, Undo2 } from "lucide-react"
import { cn } from "@repo/ui/lib/utils"
import { Textarea } from "@repo/ui/components/ui/textarea"
import Link from "@/components/app-link"
import { BottomSheet } from "@/components/bottom-sheet"
import { PageTop } from "@/components/shell/page-top"
import { ProgressiveList } from "@/components/progressive-list"
import { useI18n } from "@/lib/i18n"
import { idb } from "@/lib/offline/store"
import { isOnline, newOpId, queueOp } from "@/lib/offline/sync"
import { CASH_KINDS } from "@/lib/offline/ops"
import { fetchCashDifferences } from "@/actions/cash-difference.action"
import { applyCashOps, openTotals, settleAmount, type CashDiffRow, type CashOp, type SettleHow } from "@/lib/collection/cash-differences"

type NewCashOp = { kind: "cashSettle"; id: string; date: string; amount: number; how: SettleHow; note: string | null } | { kind: "cashUnsettle"; id: string; date: string }

export function CashDifferencesClient({ initial }: { initial: CashDiffRow[] }) {
    const { t, money, num, date: fmtDate, weekday } = useI18n()
    const params = useSearchParams()
    const [server, setServer] = useState(initial)
    const [mine, setMine] = useState<CashOp[]>([])
    const [openDate, setOpenDate] = useState<string | null>(() => params.get("date"))
    const [sheetOpen, setSheetOpen] = useState(() => Boolean(params.get("date")))
    const backHref = params.get("from") === "month" ? "/month" : "/more"

    // Unsent taps (offline, or this session's) laid over the server's list, so a settle shows at once.
    const outbox = useLiveQuery(() => idb().outbox.where("kind").anyOf([...CASH_KINDS]).toArray(), [], [])
    const rows = useMemo(() => {
        const byId = new Map<string, CashOp>()
        for (const o of [...(outbox as unknown as CashOp[]), ...mine]) byId.set(o.opId, o)
        return applyCashOps(server, [...byId.values()])
    }, [server, outbox, mine])
    const totals = openTotals(rows)
    const row = rows.find((r) => r.date === openDate) ?? null

    const reload = useCallback(async () => {
        if (!isOnline()) return
        try {
            setServer(await fetchCashDifferences())
        } catch {
            // keep what is on screen
        }
    }, [])

    useEffect(() => {
        const on = () => void reload()
        window.addEventListener("sajilo:synced", on)
        return () => window.removeEventListener("sajilo:synced", on)
    }, [reload])

    const send = async (op: NewCashOp) => {
        const createdAt = Date.now()
        const { opId, synced } = await queueOp(op, { wait: 5000 })
        setMine((m) => [...m, { ...op, opId, createdAt }])
        if (synced) await reload()
        else toast(t("savedOffline"))
    }

    const settle = async (r: CashDiffRow, how: SettleHow, note: string | null = null) => {
        const id = newOpId()
        setSheetOpen(false)
        await send({ kind: "cashSettle", id, date: r.date, amount: settleAmount(r), how, note })
        toast(t("cashSettledToast"), { duration: 5000, action: { label: t("undo"), onClick: () => void send({ kind: "cashUnsettle", id, date: r.date }) } })
    }

    const undo = async (r: CashDiffRow, id: string) => {
        await send({ kind: "cashUnsettle", id, date: r.date })
        toast(t("cashUndone"))
    }

    const gapWords = (d: number) => (d < 0 ? t("short", { amount: money(-d) }) : t("over", { amount: money(d) }))

    return (
        <>
            <PageTop title={t("cashDiffTitle")} backHref={backHref} />
            <div className="space-y-4 px-4 pt-4">
                <section className="rounded-[22px] bg-ink p-4 text-paper">
                    {totals.days === 0 ? (
                        <p className="flex items-center gap-2 text-[16px] font-semibold">
                            <CheckCircle2 className="h-6 w-6 shrink-0 text-[#7fd3a1]" /> {t("cashDiffNone")}
                        </p>
                    ) : (
                        <>
                            <div className="flex items-baseline justify-between gap-3">
                                <p className="text-[15px] text-paper/70">{t("cashDiffToSettle")}</p>
                                <p className="shrink-0 text-[14px] text-paper/70">{t("cashDiffOpenDays", { count: num(totals.days) })}</p>
                            </div>
                            {totals.short > 0 && <p className="mt-1 text-[26px] font-semibold leading-tight tabular text-[#ffb4a8]">{t("short", { amount: money(totals.short) })}</p>}
                            {totals.extra > 0 && <p className="mt-1 text-[22px] font-semibold leading-tight tabular text-[#7fd3a1]">{t("over", { amount: money(totals.extra) })}</p>}
                        </>
                    )}
                </section>

                <ProgressiveList
                    items={rows}
                    getKey={(r) => r.date}
                    empty={<p className="px-4 py-8 text-center text-[14px] text-ink-3">-</p>}
                    render={(r) => {
                        const raw = r.counted - r.collected
                        return (
                            <button
                                type="button"
                                onClick={() => {
                                    setOpenDate(r.date)
                                    setSheetOpen(true)
                                }}
                                className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-paper-2"
                            >
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[15px] font-semibold text-ink">
                                        {fmtDate(r.date, true)} <span className="font-normal text-ink-3">· {weekday(r.date)}</span>
                                    </span>
                                    <span className="block truncate text-[12px] text-ink-3 tabular">
                                        {t("cashDiffAppCounted", { app: money(r.collected), counted: money(r.counted) })}
                                    </span>
                                </span>
                                <span className="flex shrink-0 flex-col items-end gap-1">
                                    <span className={cn("text-[15px] font-semibold tabular", r.open ? "text-[#8a5a08]" : "text-ink-3")}>
                                        {gapWords(r.open ? r.diff : raw)}
                                    </span>
                                    <span
                                        className={cn(
                                            "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                                            r.open ? "bg-flag-soft text-[#8a5a08]" : "bg-paid-soft text-paid",
                                        )}
                                    >
                                        {r.open ? t("cashDiffOpenTag") : t("cashDiffSettled")}
                                    </span>
                                </span>
                            </button>
                        )
                    }}
                />
            </div>

            {row && (
                <SettleSheet
                    key={row.date}
                    open={sheetOpen}
                    row={row}
                    title={`${weekday(row.date)}, ${fmtDate(row.date, true)}`}
                    description={row.open ? gapWords(row.diff) : t("cashSettledAll")}
                    onClose={() => setSheetOpen(false)}
                    onSettle={settle}
                    onUndo={undo}
                />
            )}
        </>
    )
}

function SettleSheet({
    open,
    row,
    title,
    description,
    onClose,
    onSettle,
    onUndo,
}: {
    open: boolean
    row: CashDiffRow
    title: string
    description: string
    onClose: () => void
    onSettle: (r: CashDiffRow, how: SettleHow, note?: string | null) => void
    onUndo: (r: CashDiffRow, id: string) => void
}) {
    const { t, money } = useI18n()
    const [other, setOther] = useState(false)
    const [note, setNote] = useState("")
    const short = row.diff < 0
    const howLabel = (how: SettleHow, amount: number) =>
        how === "found" ? t("cashHowFound") : how === "own_pocket" ? (amount > 0 ? t("cashHowOwnPocket") : t("cashHowOwnMoney")) : t("cashHowOther")

    return (
        <BottomSheet open={open} onOpenChange={(o) => !o && onClose()} title={title} description={description}>
            <div className="space-y-2 rounded-[20px] bg-card px-4 py-3 text-[15px] ring-1 ring-line">
                <Line label={t("appSays")} value={money(row.collected)} />
                <Line label={t("countedCash")} value={money(row.counted)} />
                <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
                    {row.locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
                    {row.locked ? t("dayLocked") : t("cashDiffReopened")}
                </p>
            </div>

            {row.settlements.length > 0 && (
                <ul className="mt-3 divide-y divide-line rounded-[20px] bg-card px-4 ring-1 ring-line">
                    {row.settlements.map((s) => (
                        <li key={s.id} className="flex items-center gap-3 py-2.5">
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-[15px] font-medium text-ink">{howLabel(s.how, s.amount)}</span>
                                {s.note && <span className="block truncate text-[12px] text-ink-3">{s.note}</span>}
                            </span>
                            <span className="shrink-0 text-[15px] font-semibold tabular text-ink">
                                {s.amount > 0 ? "+" : "-"} {money(Math.abs(s.amount))}
                            </span>
                            <button
                                type="button"
                                onClick={() => onUndo(row, s.id)}
                                className="flex h-10 shrink-0 items-center gap-1 rounded-full bg-paper-2 px-3 text-[13px] font-semibold text-ink-2"
                            >
                                <Undo2 className="h-4 w-4" /> {t("undo")}
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            {row.open && (
                <>
                    <p className="mt-4 text-[15px] font-semibold text-ink">{t("cashDiffWhat")}</p>
                    <div className="mt-2 space-y-2">
                        {short && <Choice onClick={() => onSettle(row, "found")}>{t("cashHowFound")}</Choice>}
                        <Choice onClick={() => onSettle(row, "own_pocket")}>{short ? t("cashHowOwnPocket") : t("cashHowOwnMoney")}</Choice>
                        <Link
                            href={`/today/finish?date=${row.date}&from=cash`}
                            className="flex min-h-12 w-full items-center justify-between gap-2 rounded-2xl bg-card px-4 py-2 text-left text-[15px] font-semibold text-ink ring-1 ring-line active:bg-paper-2"
                        >
                            {t("cashHowFix")} <ChevronRight className="h-5 w-5 shrink-0 text-ink-3" />
                        </Link>
                        {other ? (
                            <div className="rounded-2xl bg-card p-3 ring-1 ring-line">
                                <Textarea
                                    autoFocus
                                    value={note}
                                    maxLength={300}
                                    onChange={(e) => setNote(e.target.value)}
                                    placeholder={t("cashNotePlaceholder")}
                                    className="min-h-20 text-[15px]"
                                />
                                <button
                                    type="button"
                                    disabled={!note.trim()}
                                    onClick={() => onSettle(row, "other", note.trim())}
                                    className="mt-2 flex h-12 w-full items-center justify-center rounded-2xl bg-ink text-[16px] font-semibold text-paper disabled:opacity-30"
                                >
                                    {t("save")}
                                </button>
                            </div>
                        ) : (
                            <Choice onClick={() => setOther(true)}>{t("cashHowOther")}</Choice>
                        )}
                    </div>
                </>
            )}
        </BottomSheet>
    )
}

function Choice({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex min-h-12 w-full items-center rounded-2xl bg-card px-4 py-2 text-left text-[15px] font-semibold text-ink ring-1 ring-line active:bg-paper-2"
        >
            {children}
        </button>
    )
}

function Line({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-ink-2">{label}</span>
            <span className="shrink-0 font-semibold tabular text-ink">{value}</span>
        </div>
    )
}
