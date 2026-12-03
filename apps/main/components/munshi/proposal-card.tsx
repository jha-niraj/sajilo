"use client"

import { motion } from "framer-motion"
import { ArrowDownUp, CalendarCheck, CalendarOff, Check, CircleAlert, HandCoins, ListChecks, Lock, Scale, LockOpen, Smartphone, Undo2, UserPen, UserPlus, UserRoundX, Wallet, X } from "lucide-react"
import { cn } from "@repo/ui/lib/utils"
import { useI18n } from "@/lib/i18n"
import type { Proposal } from "@/lib/munshi/types"

const ICON: Record<Proposal["kind"], typeof Wallet> = {
    mark_payment: Wallet,
    mark_many: ListChecks,
    close_day: Lock,
    reopen_day: LockOpen,
    add_customer: UserPlus,
    update_customer: UserPen,
    move_customer: ArrowDownUp,
    customer_active: UserRoundX,
    add_holiday: CalendarOff,
    remove_holiday: CalendarCheck,
    add_loan: HandCoins,
    add_repayment: HandCoins,
    close_loan: HandCoins,
    remove_repayment: Undo2,
    recharge_sale: Smartphone,
    recharge_buy: Smartphone,
    recharge_count: Smartphone,
    recharge_payback: Smartphone,
    recharge_undo: Undo2,
    settle_cash: Scale,
}

export function ProposalCard({
    p,
    busy,
    onConfirm,
    onCancel,
    compact,
}: {
    p: Proposal
    busy?: boolean
    onConfirm: () => void
    onCancel: () => void
    compact?: boolean
}) {
    const { t } = useI18n()
    const Icon = ICON[p.kind] ?? Wallet
    const pending = p.status === "pending"
    return (
        <motion.div
            layout
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
                "overflow-hidden rounded-[22px] bg-card ring-1",
                pending ? "ring-saffron/40 shadow-[0_12px_30px_-18px_rgb(200_97_31/0.6)]" : "ring-line",
                compact && "rounded-2xl",
            )}
        >
            <div className="flex items-start gap-3 p-4">
                <span
                    className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                        p.status === "done" ? "bg-sky-soft text-sky-ink ring-1 ring-sky-wash" : p.status === "failed" ? "bg-miss-soft text-miss" : "bg-saffron-soft text-saffron",
                    )}
                >
                    {p.status === "done" ? <Check className="h-5 w-5" strokeWidth={3} /> : p.status === "failed" ? <CircleAlert className="h-5 w-5" /> : <Icon className="h-5 w-5" />}
                </span>
                <div className="min-w-0 flex-1">
                    <p className={cn("text-[15px] font-semibold leading-snug text-ink", p.status === "cancelled" && "text-ink-3 line-through")}>{p.title}</p>
                    {p.lines.length > 0 && <p className="mt-0.5 text-[14px] text-ink-3">{p.lines.join(" · ")}</p>}
                    {!pending && (
                        <p className={cn("mt-1 text-[13px] font-semibold", p.status === "done" ? "text-sky-ink" : p.status === "failed" ? "text-miss" : "text-ink-3")}>
                            {p.status === "done" ? t("savedDone") : p.status === "failed" ? t("failedLabel") : t("cancelledLabel")}
                        </p>
                    )}
                </div>
            </div>
            {pending && (
                <div className="grid grid-cols-[1fr_2fr] gap-2 px-4 pb-4">
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onCancel}
                        className="flex h-12 items-center justify-center gap-1.5 rounded-full bg-card font-semibold text-ink-2 ring-1 ring-line transition-colors active:bg-paper-2 disabled:opacity-50"
                    >
                        <X className="h-4 w-4" /> {t("cancel")}
                    </button>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onConfirm}
                        className="flex h-12 items-center justify-center gap-1.5 rounded-full bg-ink font-semibold text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] transition-[background-color,transform] active:scale-[0.98] active:bg-black disabled:opacity-50"
                    >
                        <Check className="h-5 w-5" strokeWidth={3} /> {t("confirm")}
                    </button>
                </div>
            )}
        </motion.div>
    )
}
