"use client"

import { groupIndian } from "@/lib/format"
import { formDigits, formLabels, formTotal, NOTES_LEFT, NOTES_RIGHT, notesTotal, ROWS_PER_PAGE, type FormLang, type FormRow, type NoteCount } from "@/lib/reports/bank-form"

export const PAGE_W = 794
export const PAGE_H = 1122

export interface FormHeader {
    collector: string
    branch: string
    code: string
    date: string
}

/**
 * The bank's monthly deposit form as A4 portrait pages: the header on every page, 25 rows a page,
 * the total and the note count (नगद विवरण) on the last one. Only the form's structure and labels.
 */
export function BankFormPages({
    pages,
    rows,
    lang,
    header,
    notes,
    pageRef,
}: {
    pages: FormRow[][]
    rows: FormRow[]
    lang: FormLang
    header: FormHeader
    notes: NoteCount
    pageRef?: (i: number, el: HTMLDivElement | null) => void
}) {
    const L = formLabels(lang)
    const d = (v: string | number) => formDigits(v, lang)
    const amt = (v: number) => d(groupIndian(v))
    const total = formTotal(rows)
    const counted = notesTotal(notes)
    const line = "border-b border-dotted border-black/60"

    return (
        <>
            {pages.map((page, p) => {
                const last = p === pages.length - 1
                const blanks = ROWS_PER_PAGE - page.length
                return (
                    <div
                        key={p}
                        ref={(el) => pageRef?.(p, el)}
                        className="bf-page flex flex-col bg-white px-11 py-9 text-[13px] leading-tight text-black"
                        style={{ width: PAGE_W, height: PAGE_H }}
                    >
                        <div className="grid grid-cols-[1fr_0.75fr] border border-black">
                            <HeadCell label={L.collector} value={header.collector} line={line} className="border-b border-r border-black" />
                            <HeadCell label={L.code} value={d(header.code)} line={line} className="border-b border-black" />
                            <HeadCell label={L.branch} value={header.branch} line={line} className="border-r border-black" />
                            <HeadCell label={L.date} value={header.date} line={line} />
                        </div>

                        <table className="bf-table w-full table-fixed border-collapse">
                            <colgroup>
                                <col style={{ width: "36%" }} />
                                <col style={{ width: "10%" }} />
                                <col style={{ width: "22%" }} />
                                <col style={{ width: "12%" }} />
                                <col style={{ width: "20%" }} />
                            </colgroup>
                            <thead>
                                <tr className="h-[30px] text-[12.5px] font-semibold">
                                    <th>{L.name}</th>
                                    <th>{L.scheme}</th>
                                    <th>{L.account}</th>
                                    <th>{L.denomination}</th>
                                    <th>{L.amount}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {page.map((r) => (
                                    <tr key={r.id} className="h-[28px]">
                                        <td className="truncate px-1.5 font-medium">{r.name}</td>
                                        <td className="text-center">{d(r.scheme)}</td>
                                        <td className="text-center tracking-wide">{d(r.account)}</td>
                                        <td />
                                        <td className="px-2 text-right">{r.amount ? amt(r.amount) : ""}</td>
                                    </tr>
                                ))}
                                {Array.from({ length: blanks }, (_, i) => (
                                    <tr key={`b${i}`} className="h-[28px]">
                                        <td />
                                        <td />
                                        <td />
                                        <td />
                                        <td />
                                    </tr>
                                ))}
                                {last && (
                                    <tr className="h-[30px] font-bold">
                                        <td colSpan={4} className="text-center">
                                            {L.total}
                                        </td>
                                        <td className="px-2 text-right">{amt(total)}</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>

                        {last && (
                            <div className="mt-3">
                                <p className="mb-1 text-center font-semibold">{L.cash}</p>
                                <table className="bf-table w-full table-fixed border-collapse">
                                    <tbody>
                                        {NOTES_LEFT.map((n, i) => {
                                            const m = NOTES_RIGHT[i]!
                                            return (
                                                <tr key={n} className="h-[28px]">
                                                    <NoteCells n={n} count={notes[n]} d={d} amt={amt} />
                                                    <NoteCells n={m} count={notes[m]} d={d} amt={amt} />
                                                </tr>
                                            )
                                        })}
                                        <tr className="h-[28px] font-bold">
                                            <td colSpan={5} className="px-2 text-right">
                                                {L.notesTotal}
                                            </td>
                                            <td className="px-2 text-right">{counted ? amt(counted) : ""}</td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <p className="mt-auto pt-2 text-right text-[11px] text-black/60">
                            {d(p + 1)} / {d(pages.length)}
                        </p>
                    </div>
                )
            })}
        </>
    )
}

function HeadCell({ label, value, line, className }: { label: string; value: string; line: string; className?: string }) {
    return (
        <div className={`flex h-[34px] items-end gap-2 px-2 pb-1.5 ${className ?? ""}`}>
            <span className="shrink-0 text-[12px]">{label} :</span>
            <span className={`min-w-0 flex-1 truncate text-[15px] font-semibold ${line}`}>{value || " "}</span>
        </div>
    )
}

function NoteCells({ n, count, d, amt }: { n: number; count?: number; d: (v: string | number) => string; amt: (v: number) => string }) {
    return (
        <>
            <td className="w-[13%] px-2">{d(n)} x</td>
            <td className="w-[12%] text-center">{count ? d(count) : ""}</td>
            <td className="w-[25%] px-2 text-right">{count ? amt(n * count) : ""}</td>
        </>
    )
}
