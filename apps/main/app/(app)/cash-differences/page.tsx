import type { Metadata } from "next"
import { fetchCashDifferences } from "@/actions/cash-difference.action"
import { CashDifferencesClient } from "@/components/cash/cash-differences-client"

export const metadata: Metadata = { title: "Cash differences" }

export default async function CashDifferencesPage() {
    const rows = await fetchCashDifferences()
    return <CashDifferencesClient initial={rows} />
}
