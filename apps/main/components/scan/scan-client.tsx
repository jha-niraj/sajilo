"use client"

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { CalendarDays, Camera, Check, ChevronDown, ChevronRight, Eye, EyeOff, FileText, HandCoins, Images, Plus, RotateCw, Trash2, Users, ZoomIn } from "lucide-react"
import { Input } from "@repo/ui/components/ui/input"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@repo/ui/components/ui/collapsible"
import { ScrollArea } from "@repo/ui/components/ui/scroll-area"
import { cn } from "@repo/ui/lib/utils"
import { Loader } from "@repo/ui/components/ui/loader"
import { useConfirm } from "@repo/ui/components/ui/use-confirm"
import { DateField } from "@/components/day-picker"
import { bsToAd } from "@repo/calendar"
import { toNepalDateStr } from "@repo/calendar"
import { PageTop } from "@/components/shell/page-top"
import { useI18n } from "@/lib/i18n"
import { toAsciiDigits } from "@/lib/phone"
import { refreshDay } from "@/lib/offline/sync"
import { applyScan, deleteScan, pollScan, recentScans, rereadScan, saveScanDraft, startScan, type RecentScan, type ScanDraftRow, type ScanState } from "@/actions/scan.action"
import { checkScanRows, type CheckReason, type ScanField } from "@/lib/scan/checks"
import type { CustomerRow } from "@/actions/customer.action"
import type { DictKey } from "@/lib/dict"
import type { ScanKind } from "@/lib/scan/structure"
import { compressImage } from "./compress"
import { Choice } from "@/components/choice"
import { isOnline } from "@/lib/offline/network"

type Phase = "pick" | "opening" | "uploading" | "reading" | "structuring" | "review" | "applied" | "failed"

type EditRow = ScanDraftRow

const CHECK_LABEL: Record<CheckReason, DictKey> = {
    accountDigits: "scanCheckAccountDigits",
    accountDuplicate: "scanCheckAccountDuplicate",
    accountRun: "scanCheckAccountRun",
    amountOdd: "scanCheckAmountOdd",
    amountLarge: "scanCheckAmountLarge",
}
const FIELD_OF: Partial<Record<keyof EditRow, ScanField>> = {
    name: "name",
    amount: "amount",
    account: "account",
    scheme: "scheme",
    date: "date",
    phone: "phone",
    rate: "rate",
    customerId: "name",
}
const ZOOMS = [1, 2, 3]

/** Drafts saved before scheme no. and doubts existed. */
const fillRow = (r: EditRow): EditRow => ({ ...r, scheme: r.scheme ?? "", doubt: r.doubt ?? [], note: r.note ?? "", ok: r.ok ?? false })

const KIND_LABEL: Record<ScanKind, DictKey> = { customers: "scanCustomers", collections: "scanCollections", loans: "scanLoans" }
const KIND_HINT: Record<ScanKind, DictKey> = { customers: "scanHintCustomers", collections: "scanHintCollections", loans: "scanHintLoans" }
const KIND_ICON: Record<ScanKind, typeof Users> = { customers: Users, collections: CalendarDays, loans: HandCoins }
const STATUS_LABEL: Record<RecentScan["status"], DictKey> = {
    reading: "scanStatusReading",
    structuring: "scanStatusReading",
    review: "scanStatusReview",
    applied: "scanStatusApplied",
    failed: "scanStatusFailed",
}

/** Keeps the open scan in the address (?id=), so a refresh or coming back reopens it. */
function setUrlScan(id: string | null) {
    const url = new URL(window.location.href)
    if (id) url.searchParams.set("id", id)
    else url.searchParams.delete("id")
    window.history.replaceState(null, "", url.pathname + url.search)
}

function safeBsToAd(d: { year: number; month: number; day: number } | null, fallback: string): string {
    if (!d) return fallback
    try {
        const ad = bsToAd(d)
        return ad > fallback ? fallback : ad
    } catch {
        return fallback
    }
}

const norm = (s: string) => s.toLowerCase().replace(/[\s.\-_]/g, "")

function matchCustomer(name: string, customers: CustomerRow[]): string {
    const n = norm(name)
    if (!n) return ""
    const exact = customers.find((c) => norm(c.name) === n)
    if (exact) return exact.id
    const partial = customers.find((c) => norm(c.name).includes(n) || n.includes(norm(c.name)))
    return partial?.id ?? ""
}

const MONEY_FIELDS: ScanField[] = ["account", "amount", "scheme"]

export function ScanClient({
    initialKind,
    initialId,
    initialRecent,
    customers,
    today,
    defaultRate,
}: {
    initialKind: ScanKind
    initialId: string | null
    initialRecent: RecentScan[]
    customers: CustomerRow[]
    today: string
    defaultRate: number
}) {
    const { t, money, date } = useI18n()
    const router = useRouter()
    const [kind, setKind] = useState<ScanKind>(initialKind)
    const [phase, setPhase] = useState<Phase>(initialId ? "opening" : "pick")
    const [scanId, setScanId] = useState<string | null>(initialId)
    const [recent, setRecent] = useState<RecentScan[]>(initialRecent)
    const [applied, setApplied] = useState<{ at: string | null; count: number } | null>(null)
    const { confirm: ask, confirmDialog } = useConfirm()
    const [rows, setRows] = useState<EditRow[]>([])
    const [rawText, setRawText] = useState("")
    const [aiUsed, setAiUsed] = useState(true)
    const [preview, setPreview] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)
    const [zoom, setZoom] = useState(1)
    const [photoOpen, setPhotoOpen] = useState(true)
    const [hasDraft, setHasDraft] = useState(false)
    const rowEls = useRef(new Map<string, HTMLLIElement>())
    const cameraId = useId()
    const galleryId = useId()

    // The rows as last loaded or saved, so the draft is only written when he actually changed something.
    const savedRows = useRef("")

    const showState = useCallback(
        (s: ScanState) => {
            setKind(s.kind)
            if (!preview && s.hasPhoto && !s.isPdf) setPreview(`/api/scan-photo/${s.id}`)
            if (s.status === "review" || s.status === "applied") {
                setRawText(s.rawText)
                setAiUsed(s.result.ai)
                const next = (s.draft ?? toEditRows(s.result)).map(fillRow)
                savedRows.current = JSON.stringify(next)
                setRows(next)
                setHasDraft(Boolean(s.draft))
                if (s.status === "applied") setApplied({ at: s.appliedAt, count: s.appliedCount })
                setPhase(s.status)
            } else if (s.status === "failed") {
                setPhase("failed")
            } else {
                setPhase(s.status === "structuring" ? "structuring" : "reading")
            }
        },
        [preview], // eslint-disable-line react-hooks/exhaustive-deps
    )

    // Reopen the scan in the address (after a refresh, or from Recent scans).
    useEffect(() => {
        if (phase !== "opening" || !scanId) return
        let stop = false
        pollScan(scanId)
            .then((s) => {
                if (stop) return
                if (s.status === "failed" && s.error === "not_found") return reset()
                showState(s)
            })
            .catch(() => !stop && setPhase("failed"))
        return () => {
            stop = true
        }
    }, [phase, scanId]) // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!scanId || (phase !== "reading" && phase !== "structuring")) return
        let stop = false
        const tick = async () => {
            if (stop) return
            const s: ScanState = await pollScan(scanId).catch(() => ({ id: scanId, kind, status: "reading" as const, hasPhoto: false, isPdf: false }))
            if (stop) return
            showState(s)
            if (s.status === "reading" || s.status === "structuring") setTimeout(tick, 3000)
        }
        const id = setTimeout(tick, 2500)
        return () => {
            stop = true
            clearTimeout(id)
        }
    }, [scanId, phase]) // eslint-disable-line react-hooks/exhaustive-deps

    // Save his edits as he goes, so nothing is lost if the app is closed before Save all.
    useEffect(() => {
        if (phase !== "review" || !scanId) return
        const json = JSON.stringify(rows)
        if (json === savedRows.current) return
        const timer = setTimeout(() => {
            savedRows.current = json
            setHasDraft(true)
            void saveScanDraft(scanId, rows).catch(() => {})
        }, 700)
        return () => clearTimeout(timer)
    }, [rows, phase, scanId])

    const toEditRows = (r: Extract<ScanState, { status: "review" }>["result"]): EditRow[] => {
        if (r.kind === "customers")
            return r.rows.map((x, i) => ({
                key: `r${i}`,
                name: x.name,
                amount: x.dailyAmount ? String(x.dailyAmount) : "",
                phone: x.phone ?? "",
                account: x.accountNo ?? "",
                scheme: x.schemeNo ?? "",
                date: safeBsToAd(x.openedOn, today),
                rate: "",
                customerId: "",
                low: x.confidence === "low" || !x.dailyAmount,
                doubt: x.dailyAmount ? x.doubt : [...x.doubt, "amount"],
                note: x.note ?? "",
            }))
        if (r.kind === "collections")
            return r.rows.map((x, i) => {
                const customerId = matchCustomer(x.name, customers)
                return {
                    key: `r${i}`,
                    name: x.name,
                    amount: x.amount ? String(x.amount) : "",
                    phone: "",
                    account: "",
                    date: safeBsToAd(x.date, today),
                    rate: "",
                    customerId,
                    low: x.confidence === "low" || !customerId || !x.date || !x.amount,
                    doubt: x.doubt,
                    note: x.note ?? "",
                }
            })
        return r.rows.map((x, i) => ({
            key: `r${i}`,
            name: x.name,
            amount: x.amount ? String(x.amount) : "",
            phone: x.phone ?? "",
            account: "",
            date: safeBsToAd(x.date, today),
            rate: String(x.ratePer100 ?? defaultRate),
            customerId: "",
            low: x.confidence === "low" || !x.amount || !x.date,
            doubt: x.doubt,
            note: x.note ?? "",
        }))
    }

    const onFile = async (file: File | undefined) => {
        if (!file) return
        if (!isOnline()) return void toast(t("needsInternet"))
        setPhase("uploading")
        setPreview(URL.createObjectURL(file))
        const small = await compressImage(file)
        const fd = new FormData()
        fd.set("kind", kind)
        fd.set("file", small)
        try {
            const res = await startScan(fd)
            if ("error" in res) {
                toast.error(t("scanFailed"))
                setPhase("failed")
                return
            }
            setScanId(res.id)
            setUrlScan(res.id)
            setPhase("reading")
        } catch {
            toast.error(t("scanFailed"))
            setPhase("failed")
        }
    }

    const pickFile = (input: HTMLInputElement) => {
        const file = input.files?.[0]
        // Cleared so picking the same photo again still fires onChange.
        input.value = ""
        void onFile(file)
    }

    // Editing a field settles the model's doubt about it; the code checks below run again on the new value.
    const update = (key: string, patch: Partial<EditRow>) =>
        setRows((rs) =>
            rs.map((r) => {
                if (r.key !== key) return r
                const touched = (Object.keys(patch) as (keyof EditRow)[]).map((k) => FIELD_OF[k])
                return { ...r, ...patch, low: false, doubt: (r.doubt ?? []).filter((d) => !touched.includes(d)) }
            }),
        )

    const checks = useMemo(() => checkScanRows(kind, rows), [kind, rows])
    const flags = rows.map((r, i) => {
        const f = new Map<ScanField, string>()
        if (r.ok) return f
        for (const d of r.doubt ?? []) f.set(d, t("scanCheckModel"))
        for (const c of checks[i] ?? []) f.set(c.field, t(CHECK_LABEL[c.reason]))
        return f
    })
    // On a customer list only money fields hold him up (his worry: wrong account numbers and amounts);
    // a doubtful name or date is still marked on its field, but does not count as a row to check.
    const needsCheck = (i: number) =>
        !rows[i]!.ok && (kind === "customers" ? [...flags[i]!.keys()].some((f) => MONEY_FIELDS.includes(f)) : rows[i]!.low || flags[i]!.size > 0)
    const toCheck = rows.filter((_, i) => needsCheck(i)).length
    const lastJump = useRef(-1)
    const nextToCheck = () => {
        const order = rows.map((_, i) => i).filter(needsCheck)
        if (order.length === 0) return
        const at = order.find((i) => i > lastJump.current) ?? order[0]!
        lastJump.current = at
        rowEls.current.get(rows[at]!.key)?.scrollIntoView({ behavior: "smooth", block: "center" })
    }

    const readAgain = async () => {
        if (!scanId) return
        if (!isOnline()) return void toast(t("needsInternet"))
        if (hasDraft || JSON.stringify(rows) !== savedRows.current) {
            const ok = await ask({ title: t("scanReadAgainTitle"), description: t("scanReadAgainBody"), confirmText: t("scanReadAgain"), cancelText: t("cancel") })
            if (!ok) return
        }
        const res = await rereadScan(scanId).catch(() => ({ ok: false }))
        if (!res.ok) return void toast.error(t("somethingWrong"))
        setHasDraft(false)
        setPhase("structuring")
    }

    const save = async () => {
        if (!scanId) return
        if (toCheck > 0) {
            const ok = await ask({
                title: t("scanUncheckedTitle", { count: toCheck }),
                description: t("scanUncheckedBody"),
                confirmText: t("scanSaveAnyway"),
                cancelText: t("cancel"),
            })
            if (!ok) return nextToCheck()
        }
        const noAmount = rows.filter((r) => r.name.trim() && !(Number(r.amount) > 0)).length
        if (noAmount > 0) {
            const ok = await ask({
                title: t("scanNoAmountTitle", { count: noAmount }),
                description: t("scanNoAmountBody"),
                confirmText: t("scanSaveAnyway"),
                cancelText: t("cancel"),
            })
            if (!ok) return
        }
        setSaving(true)
        try {
            let res: { count: number; already?: boolean }
            if (kind === "customers") {
                res = await applyScan(scanId, {
                    kind,
                    rows: rows
                        .filter((r) => r.name.trim() && Number(r.amount) > 0)
                        .map((r) => ({
                            name: r.name,
                            dailyAmount: Number(r.amount),
                            phone: r.phone || null,
                            accountNo: r.account || null,
                            schemeNo: r.scheme || null,
                            startDate: r.date || null,
                        })),
                })
            } else if (kind === "collections") {
                res = await applyScan(scanId, {
                    kind,
                    rows: rows
                        .filter((r) => r.customerId && Number(r.amount) > 0)
                        .map((r) => ({ customerId: r.customerId, date: r.date, amount: Number(r.amount) })),
                })
            } else {
                res = await applyScan(scanId, {
                    kind,
                    rows: rows
                        .filter((r) => r.name.trim() && Number(r.amount) > 0)
                        .map((r) => ({ name: r.name, amount: Number(r.amount), date: r.date, ratePer100: Number(r.rate) || defaultRate, phone: r.phone || null })),
                })
            }
            if (res.already) {
                toast(t("scanAlreadySaved"))
                setPhase("opening")
                return
            }
            toast.success(`${t("saved")} · ${res.count}`)
            void refreshDay()
            router.push(kind === "customers" ? "/manage" : kind === "loans" ? "/loans" : "/month")
        } catch {
            toast.error(t("somethingWrong"))
        } finally {
            setSaving(false)
        }
    }

    function reset() {
        setPhase("pick")
        setScanId(null)
        setRows([])
        setPreview(null)
        setApplied(null)
        setRawText("")
        setUrlScan(null)
        void recentScans().then(setRecent).catch(() => {})
    }

    const openScan = (id: string) => {
        if (!isOnline()) return void toast(t("needsInternet"))
        setPreview(null)
        setScanId(id)
        setUrlScan(id)
        setPhase("opening")
    }

    const removeScan = async (r: RecentScan) => {
        const ok = await ask({ title: t("deleteScanTitle"), description: t("deleteScanBody"), confirmText: t("delete"), cancelText: t("cancel"), destructive: true })
        if (!ok) return
        setRecent((xs) => xs.filter((x) => x.id !== r.id))
        await deleteScan(r.id).catch(() => toast.error(t("somethingWrong")))
    }

    return (
        <>
            <PageTop title={t("scanTitle")} backHref={kind === "customers" ? "/manage" : kind === "loans" ? "/loans" : "/more"} />
            <div className="space-y-4 px-4 pt-4">
                {phase === "pick" && (
                    <>
                        <section className="space-y-2">
                            <p className="px-1 text-[13px] font-semibold uppercase tracking-wide text-ink-3">{t("scanWhatPage")}</p>
                            <div className="grid grid-cols-3 gap-2">
                                {(Object.keys(KIND_LABEL) as ScanKind[]).map((k) => {
                                    const Icon = KIND_ICON[k]
                                    const on = kind === k
                                    return (
                                        <button
                                            key={k}
                                            type="button"
                                            onClick={() => setKind(k)}
                                            aria-pressed={on}
                                            className={cn(
                                                "flex min-h-[88px] flex-col items-center justify-center gap-1.5 rounded-2xl px-1.5 py-2.5 text-center text-[13.5px] font-semibold leading-tight transition-colors",
                                                on ? "bg-card text-ink ring-2 ring-saffron" : "bg-paper-2 text-ink-2",
                                            )}
                                        >
                                            <Icon className={cn("h-6 w-6", on ? "text-saffron" : "text-ink-3")} />
                                            {t(KIND_LABEL[k])}
                                        </button>
                                    )
                                })}
                            </div>
                        </section>

                        <div className="rounded-[24px] bg-card p-5 ring-1 ring-line">
                            <p className="text-[17px] font-semibold text-ink">{t(KIND_LABEL[kind])}</p>
                            <p className="mt-1 text-[14.5px] leading-snug text-ink-2">{t(KIND_HINT[kind])}</p>
                            <div className="mt-4 grid gap-2.5">
                                {/* Labels, not input.click() on a hidden input: iPhone home-screen apps ignore the scripted click. */}
                                <label
                                    htmlFor={cameraId}
                                    className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-ink text-[16px] font-semibold text-paper active:opacity-90"
                                >
                                    <Camera className="h-6 w-6" /> {t("takePhoto")}
                                </label>
                                <label
                                    htmlFor={galleryId}
                                    className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-paper-2 text-[15px] font-semibold text-ink active:bg-line"
                                >
                                    <Images className="h-5 w-5" /> {t("choosePhoto")}
                                </label>
                            </div>
                            <p className="mt-3 text-center text-[13px] text-ink-3">{t("scanTip")}</p>
                            <input id={cameraId} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} onChange={(e) => pickFile(e.currentTarget)} />
                            <input id={galleryId} type="file" accept="image/*,application/pdf" className="sr-only" tabIndex={-1} onChange={(e) => pickFile(e.currentTarget)} />
                        </div>

                        {recent.length > 0 && (
                            <section className="space-y-2 pb-4">
                                <p className="px-1 text-[13px] font-semibold uppercase tracking-wide text-ink-3">{t("recentScans")}</p>
                                <ul className="divide-y divide-line overflow-hidden rounded-[22px] bg-card ring-1 ring-line">
                                    {recent.map((r) => {
                                        const Icon = KIND_ICON[r.kind]
                                        const counted = r.status === "review" || r.status === "applied"
                                        return (
                                            <li key={r.id} className="flex items-center gap-1 pl-3 pr-1.5">
                                                <button type="button" onClick={() => openScan(r.id)} className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left">
                                                    <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-paper-2 text-ink-3 ring-1 ring-line">
                                                        {r.hasPhoto && !r.isPdf ? (
                                                            // eslint-disable-next-line @next/next/no-img-element -- signed R2 link behind /api/scan-photo
                                                            <img src={`/api/scan-photo/${r.id}`} alt="" loading="lazy" className="h-full w-full object-cover" />
                                                        ) : r.isPdf ? (
                                                            <FileText className="h-5 w-5" />
                                                        ) : (
                                                            <Icon className="h-5 w-5" />
                                                        )}
                                                    </span>
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-[15px] font-medium text-ink">{t(KIND_LABEL[r.kind])}</span>
                                                        <span className="block text-[12.5px] text-ink-3">
                                                            {date(toNepalDateStr(new Date(r.createdAt)), true)}
                                                            {counted && ` · ${t("scanRowsCount", { count: r.count })}`}
                                                        </span>
                                                    </span>
                                                    <span
                                                        className={cn(
                                                            "shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold",
                                                            r.status === "review" && "bg-saffron-soft text-saffron",
                                                            r.status === "applied" && "bg-paid-soft text-paid",
                                                            r.status === "failed" && "bg-miss-soft text-miss",
                                                            (r.status === "reading" || r.status === "structuring") && "bg-paper-2 text-ink-2",
                                                        )}
                                                    >
                                                        {t(STATUS_LABEL[r.status])}
                                                    </span>
                                                    <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => void removeScan(r)}
                                                    aria-label={t("delete")}
                                                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-3 active:bg-paper-2"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </li>
                                        )
                                    })}
                                </ul>
                            </section>
                        )}
                    </>
                )}

                {phase === "opening" && (
                    <div className="flex justify-center py-16">
                        <Loader size={28} dotSize={3} />
                    </div>
                )}

                {(phase === "uploading" || phase === "reading" || phase === "structuring") && (
                    <div className="overflow-hidden rounded-[22px] bg-card ring-1 ring-line">
                        {preview && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={preview} alt="" className="max-h-72 w-full object-cover opacity-60" />
                        )}
                        <div className="flex flex-col items-center gap-3 p-6">
                            <Loader size={32} dotSize={4} />
                            <p className="text-[15px] font-medium text-ink">{phase === "structuring" ? t("structuring") : t("reading")}</p>
                            {phase === "structuring" && preview && <p className="text-center text-[13.5px] text-ink-3">{t("scanReadingPhoto")}</p>}
                        </div>
                    </div>
                )}

                {phase === "failed" && (
                    <div className="rounded-[22px] bg-miss-soft p-6 text-center text-miss">
                        <p className="text-[15px] font-medium">{t("scanFailed")}</p>
                        <div className="mt-4 flex flex-wrap justify-center gap-2">
                            {scanId && preview && (
                                <button type="button" onClick={() => void readAgain()} className="rounded-2xl bg-ink px-6 py-3 font-semibold text-paper">
                                    {t("scanReadAgain")}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={reset}
                                className={cn("rounded-2xl px-6 py-3 font-semibold", scanId && preview ? "bg-card text-ink ring-1 ring-line" : "bg-ink text-paper")}
                            >
                                {t("tryAgain")}
                            </button>
                        </div>
                    </div>
                )}

                {phase === "applied" && (
                    <>
                        <div className="flex items-start gap-3 rounded-[22px] bg-paid-soft p-4">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-paid text-white">
                                <Check className="h-5 w-5" />
                            </span>
                            <div className="min-w-0">
                                <p className="text-[16px] font-semibold text-ink">{t("scanSavedTitle", { count: applied?.count ?? 0 })}</p>
                                {applied?.at && <p className="text-[14px] text-ink-2">{date(toNepalDateStr(new Date(applied.at)), true)} · {t(KIND_LABEL[kind])}</p>}
                            </div>
                        </div>
                        {rows.length > 0 && (
                            <ul className="divide-y divide-line overflow-hidden rounded-[22px] bg-card ring-1 ring-line">
                                {rows.map((r) => (
                                    <li key={r.key} className="flex items-center justify-between gap-3 px-4 py-3">
                                        <span className="min-w-0 truncate text-[15px] text-ink">{r.name || customers.find((c) => c.id === r.customerId)?.name || "-"}</span>
                                        {r.amount && <span className="shrink-0 text-[15px] font-medium tabular-nums text-ink-2">{money(Number(r.amount) || 0)}</span>}
                                    </li>
                                ))}
                            </ul>
                        )}
                        <button type="button" onClick={reset} className="flex h-12 w-full items-center justify-center rounded-2xl bg-ink text-[16px] font-semibold text-paper">
                            {t("scanAnother")}
                        </button>
                    </>
                )}

                {phase === "review" && (
                    <>
                        {preview && rows.length > 0 && (
                            // Sticky, so the page stays beside the row he is typing.
                            <div className="sticky top-0 z-20 -mx-4 space-y-2 bg-paper px-4 pb-2 pt-2">
                                {photoOpen && (
                                    <div className="relative overflow-hidden rounded-2xl bg-ink ring-1 ring-line">
                                        <ScrollArea orientation="both" viewportClassName="h-[30dvh] min-h-36">
                                            {/* eslint-disable-next-line @next/next/no-img-element -- signed R2 link behind /api/scan-photo */}
                                            <img
                                                src={preview}
                                                alt=""
                                                onClick={() => setZoom((z) => ZOOMS[(ZOOMS.indexOf(z) + 1) % ZOOMS.length]!)}
                                                style={{ width: `${zoom * 100}%`, maxWidth: "none" }}
                                                className={cn("block h-auto", zoom < 3 ? "cursor-zoom-in" : "cursor-zoom-out")}
                                            />
                                        </ScrollArea>
                                        <button
                                            type="button"
                                            aria-label={t("scanZoom")}
                                            onClick={() => setZoom((z) => ZOOMS[(ZOOMS.indexOf(z) + 1) % ZOOMS.length]!)}
                                            className="absolute right-2 top-2 flex h-9 items-center gap-1 rounded-full bg-ink/70 px-2.5 text-[13px] font-semibold text-paper"
                                        >
                                            <ZoomIn className="h-4 w-4" /> {zoom}x
                                        </button>
                                    </div>
                                )}
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={nextToCheck}
                                        disabled={toCheck === 0}
                                        className={cn(
                                            "flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full px-3.5 text-left text-[14px] font-semibold",
                                            toCheck > 0 ? "bg-flag-soft text-[#8a5a08]" : "bg-paid-soft text-paid",
                                        )}
                                    >
                                        {toCheck > 0 ? (
                                            <>
                                                <span className="min-w-0 flex-1 truncate">{t("scanToCheck", { count: toCheck })}</span>
                                                <span className="flex shrink-0 items-center">
                                                    {t("scanNextToCheck")} <ChevronDown className="h-4 w-4" />
                                                </span>
                                            </>
                                        ) : (
                                            <>
                                                <Check className="h-4 w-4 shrink-0" />
                                                <span className="min-w-0 truncate">{t("scanAllChecked")}</span>
                                            </>
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPhotoOpen((o) => !o)}
                                        aria-label={photoOpen ? t("scanHidePhoto") : t("scanShowPhoto")}
                                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-paper-2 text-ink-2"
                                    >
                                        {photoOpen ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                </div>
                            </div>
                        )}
                        {rows.length === 0 ? (
                            <div className="rounded-[22px] bg-card p-5 text-center ring-1 ring-line">
                                <p className="text-[16px] font-semibold text-ink">{t("scanNothingTitle")}</p>
                                <p className="mt-1.5 text-[15px] text-ink-2">{t("scanNothingBody", { what: t(KIND_LABEL[kind]) })}</p>
                                <button type="button" onClick={reset} className="mt-4 h-12 w-full rounded-2xl bg-ink text-[16px] font-semibold text-paper">
                                    {t("scanAnother")}
                                </button>
                            </div>
                        ) : (
                            <p className="rounded-2xl bg-saffron-soft px-4 py-3 text-[15px] text-[#7a3d10]">{aiUsed ? t("reviewRows") : t("aiNotReady")}</p>
                        )}
                        <ul className="space-y-2.5">
                            {rows.map((r, i) => {
                                const f = flags[i]!
                                const mark = (field: ScanField) => (f.has(field) ? "border-flag bg-flag-soft ring-2 ring-flag/40" : undefined)
                                const why = [...new Set([...(f.size > 0 && r.note ? [r.note] : []), ...f.values()])]
                                return (
                                    <li
                                        key={r.key}
                                        ref={(el) => {
                                            if (el) rowEls.current.set(r.key, el)
                                            else rowEls.current.delete(r.key)
                                        }}
                                        className={cn("scroll-mt-[45dvh] space-y-2 rounded-[20px] bg-card p-3 ring-1", needsCheck(i) ? "ring-2 ring-flag" : "ring-line")}
                                    >
                                        <div className="flex items-center gap-2">
                                            <span className="w-6 shrink-0 text-center text-[13px] font-semibold tabular-nums text-ink-3">{i + 1}</span>
                                            {kind === "collections" ? (
                                                <div className="min-w-0 flex-1">
                                                    <Choice
                                                        value={r.customerId}
                                                        onChange={(v) => update(r.key, { customerId: v })}
                                                        tone={r.customerId ? undefined : "warn"}
                                                        options={[{ value: "", label: `${r.name} ?` }, ...customers.map((c) => ({ value: c.id, label: c.name }))]}
                                                    />
                                                </div>
                                            ) : (
                                                <Input
                                                    value={r.name}
                                                    onChange={(e) => update(r.key, { name: e.target.value })}
                                                    placeholder={t("name")}
                                                    aria-label={t("name")}
                                                    className={cn(inputCls, "min-w-0 flex-1", mark("name"))}
                                                />
                                            )}
                                            <button
                                                type="button"
                                                aria-label={t("delete")}
                                                onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                                                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-3 active:bg-miss-soft active:text-miss"
                                            >
                                                <Trash2 className="h-5 w-5" />
                                            </button>
                                        </div>
                                        {kind === "customers" && (
                                            <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
                                                <Labeled label={t("bankAccount")}>
                                                    <Input
                                                        inputMode="numeric"
                                                        value={r.account}
                                                        onChange={(e) => update(r.key, { account: toAsciiDigits(e.target.value) })}
                                                        className={cn(inputCls, "tabular-nums", mark("account"))}
                                                    />
                                                </Labeled>
                                                <Labeled label={t("scanSchemeNo")}>
                                                    <Input
                                                        inputMode="numeric"
                                                        value={r.scheme ?? ""}
                                                        onChange={(e) => update(r.key, { scheme: toAsciiDigits(e.target.value) })}
                                                        className={cn(inputCls, "tabular-nums", mark("scheme"))}
                                                    />
                                                </Labeled>
                                            </div>
                                        )}
                                        <div className="grid grid-cols-2 gap-2">
                                            <Labeled label={kind === "customers" ? t("dailyAmount") : t("amount")}>
                                                <Input
                                                    inputMode="numeric"
                                                    value={r.amount}
                                                    onChange={(e) => update(r.key, { amount: toAsciiDigits(e.target.value).replace(/\D/g, "") })}
                                                    className={cn(inputCls, "tabular-nums", mark("amount"))}
                                                />
                                            </Labeled>
                                            <Labeled label={kind === "customers" ? t("scanOpenedOn") : t("date")}>
                                                <div className={cn("rounded-xl", f.has("date") && "ring-2 ring-flag")}>
                                                    <DateField value={r.date} onChange={(v) => update(r.key, { date: v })} max={today} className="h-11" />
                                                </div>
                                            </Labeled>
                                        </div>
                                        {kind === "customers" && (
                                            <Labeled label={t("phone")}>
                                                <Input
                                                    inputMode="tel"
                                                    value={r.phone}
                                                    onChange={(e) => update(r.key, { phone: e.target.value })}
                                                    className={cn(inputCls, mark("phone"))}
                                                />
                                            </Labeled>
                                        )}
                                        {kind === "loans" && (
                                            <Labeled label={t("rate")}>
                                                <Input
                                                    inputMode="decimal"
                                                    value={r.rate}
                                                    onChange={(e) => update(r.key, { rate: toAsciiDigits(e.target.value).replace(/[^\d.]/g, "") })}
                                                    className={cn(inputCls, mark("rate"))}
                                                />
                                            </Labeled>
                                        )}
                                        {needsCheck(i) && (
                                            <div className="flex items-start gap-2">
                                                <p className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-[#8a5a08]">{why.length > 0 ? why.join(" · ") : t("unsure")}</p>
                                                <button
                                                    type="button"
                                                    onClick={() => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, ok: true, low: false, doubt: [] } : x)))}
                                                    className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-paper-2 px-3 text-[13px] font-semibold text-ink"
                                                >
                                                    <Check className="h-4 w-4" /> {t("scanLooksRight")}
                                                </button>
                                            </div>
                                        )}
                                    </li>
                                )
                            })}
                        </ul>
                        <button
                            type="button"
                            onClick={() =>
                                setRows((rs) => [
                                    ...rs,
                                    { key: `n${Date.now()}`, name: "", amount: "", phone: "", account: "", scheme: "", date: today, rate: String(defaultRate), customerId: "", low: false, doubt: [], note: "", ok: false },
                                ])
                            }
                            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-paper-2 font-semibold text-ink"
                        >
                            <Plus className="h-5 w-5" /> {t("addRow")}
                        </button>
                        {rows.length > 0 && (
                            <button
                                type="button"
                                disabled={saving}
                                onClick={save}
                                className="flex h-12 w-full items-center justify-center rounded-2xl bg-ink text-[16px] font-semibold text-paper disabled:opacity-30"
                            >
                                {t("saveAll")} · {rows.length}
                                {kind !== "customers" && ` · ${money(rows.reduce((s, r) => s + (Number(r.amount) || 0), 0))}`}
                            </button>
                        )}
                        {preview && (
                            <button
                                type="button"
                                onClick={() => void readAgain()}
                                className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold text-ink-2 active:bg-paper-2"
                            >
                                <RotateCw className="h-4 w-4" /> {t("scanReadAgain")}
                            </button>
                        )}
                        {rawText && (
                            <Collapsible className="rounded-2xl bg-card ring-1 ring-line">
                                <CollapsibleTrigger className="group flex w-full items-center justify-between px-4 py-3 text-[15px] font-medium text-ink-2">
                                    {t("rawText")}
                                    <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" />
                                </CollapsibleTrigger>
                                <CollapsibleContent>
                                    <ScrollArea orientation="vertical" viewportClassName="max-h-64">
                                        <pre className="whitespace-pre-wrap break-words px-4 pb-4 font-sans text-[14px] text-ink-2">{rawText}</pre>
                                    </ScrollArea>
                                </CollapsibleContent>
                            </Collapsible>
                        )}
                    </>
                )}
            </div>
            {confirmDialog}
        </>
    )
}

const inputCls = "h-11 rounded-xl border-line bg-paper px-3 text-[16px] text-ink hover:bg-paper focus-visible:ring-2 focus-visible:ring-saffron"

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <label className="block min-w-0 space-y-1">
            <span className="block truncate px-1 text-[12px] font-medium text-ink-3">{label}</span>
            {children}
        </label>
    )
}
