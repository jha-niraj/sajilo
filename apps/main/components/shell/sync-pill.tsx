"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { useOnline } from "@/lib/offline/network"
import { useLiveQuery } from "dexie-react-hooks"
import { CloudCheck, CloudOff, RefreshCw } from "lucide-react"
import { cn } from "@repo/ui/lib/utils"
import { useI18n } from "@/lib/i18n"
import { idb } from "@/lib/offline/store"
import { flush, getSyncState, startSyncLoop, subscribeSync } from "@/lib/offline/sync"

/**
 * One fixed-size icon so a header never moves when the state changes. Calm: grey when all is saved
 * (green for a moment right after a save), saffron with a count while entries wait; tap to send now.
 */
export function SyncPill({ className }: { className?: string }) {
    const { t } = useI18n()
    const online = useOnline()
    const syncing = useSyncExternalStore(subscribeSync, () => getSyncState().syncing, () => false)
    const pending = useLiveQuery(() => idb().outbox.count(), [], 0)
    const [justSaved, setJustSaved] = useState(false)

    useEffect(() => startSyncLoop(), [])

    useEffect(() => {
        if (!syncing && pending === 0) {
            setJustSaved(true)
            const id = setTimeout(() => setJustSaved(false), 2500)
            return () => clearTimeout(id)
        }
    }, [syncing, pending])

    const waiting = syncing || pending > 0
    const label = !online
        ? pending
            ? `${t("offline")} · ${t("unsaved", { count: pending })}`
            : t("offline")
        : waiting
          ? pending
              ? t("unsaved", { count: pending })
              : t("syncing")
          : t("synced")

    const Icon = !online ? CloudOff : waiting ? RefreshCw : CloudCheck
    const tone = !online || waiting ? "text-saffron" : justSaved ? "text-paid" : "text-ink-3"

    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            disabled={!online || !waiting}
            onClick={() => void flush()}
            className={cn(
                "relative -mr-1.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors enabled:active:bg-paper-2 disabled:cursor-default",
                tone,
                className,
            )}
        >
            <Icon className={cn("h-5 w-5", syncing && "animate-spin")} aria-hidden />
            {pending > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-saffron px-1 text-[10px] font-semibold leading-none text-white tabular-nums">
                    {pending > 99 ? "99+" : pending}
                </span>
            )}
        </button>
    )
}
