import type { Metadata } from "next"
import { Suspense } from "react"
import { FinishClient } from "@/components/today/finish-client"
import { FinishSkeleton } from "@/components/skeletons/page-skeletons"

export const metadata: Metadata = { title: "Finish day" }

// The day comes from ?date= in the browser, so the saved offline copy of this page opens any day.
export default function FinishPage() {
    return (
        <Suspense fallback={<FinishSkeleton />}>
            <FinishClient />
        </Suspense>
    )
}
