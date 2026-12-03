import "server-only"
import { z } from "zod"
import { makeTool } from "@repo/ai/agent"
import { reorderCustomers, setCustomerActive, updateCustomer } from "@/actions/customer.action"
import { activeCustomers, allCustomers, cardWords, matchName, notFound } from "../resolve"
import { tr, writeStep } from "../write-step"
import type { MunshiWriteDef } from "../types"

export const updateCustomerDef: MunshiWriteDef = {
    name: "updateCustomer",
    kind: "update_customer",
    capability: "change a customer's details: daily amount, name, phone, bank account number, scheme no. (योजना) or note",
    isWrite: true,
    commit: async (p) => {
        await updateCustomer(String(p.id), {
            name: String(p.name),
            defaultAmount: Number(p.dailyAmount),
            phone: (p.phone as string | null) ?? null,
            bankAccountNo: (p.bankAccountNo as string | null) ?? null,
            schemeNo: (p.schemeNo as string | null) ?? null,
            note: (p.note as string | null) ?? null,
        })
        return { ok: true, message: "updated" }
    },
    build: (ctx) =>
        makeTool({
            description:
                "WRITE ACTION. Change one customer. Only pass what changes. A new daily amount applies from today on (past days keep their old amount). " +
                "schemeNo = the bank's scheme number (योजना) of the account. Use empty string to remove a phone, account, scheme no. or note. Step 1: confirm=false. Step 2: after yes, confirm=true with the same arguments.",
            parameters: z.object({
                name: z.string().describe("current name as in the list"),
                newName: z.string().optional(),
                dailyAmount: z.number().optional(),
                phone: z.string().optional(),
                bankAccountNo: z.string().optional(),
                schemeNo: z.string().optional(),
                note: z.string().optional(),
                confirm: z.boolean().optional(),
            }),
            execute: async ({ name, newName, dailyAmount, phone, bankAccountNo, schemeNo, note, confirm }) => {
                const m = matchName(await activeCustomers(ctx), name)
                if (!m.hit) return notFound(m.candidates)
                const c = m.hit
                const next = {
                    id: c.id,
                    name: newName?.trim() || c.name,
                    dailyAmount: dailyAmount ? Math.round(dailyAmount) : c.defaultAmount,
                    phone: phone === undefined ? c.phone : phone.trim() || null,
                    bankAccountNo: bankAccountNo === undefined ? c.bankAccountNo : bankAccountNo.trim() || null,
                    schemeNo: schemeNo === undefined ? c.schemeNo : schemeNo.trim() || null,
                    note: note === undefined ? c.note : note.trim() || null,
                }
                if (!(next.dailyAmount > 0)) return { error: "the daily amount must be above zero" }
                const w = cardWords(ctx.lang)
                const changes: string[] = []
                if (next.name !== c.name) changes.push(tr(ctx.lang, `Name: ${next.name}`, `नाम: ${next.name}`))
                if (next.dailyAmount !== c.defaultAmount) changes.push(tr(ctx.lang, `Daily: ${w.rs(c.defaultAmount)} → ${w.rs(next.dailyAmount)}`, `दैनिक: ${w.rs(c.defaultAmount)} → ${w.rs(next.dailyAmount)}`))
                if (next.phone !== c.phone) changes.push(tr(ctx.lang, `Phone: ${next.phone ?? "removed"}`, `फोन: ${next.phone ?? "हटाउने"}`))
                if (next.bankAccountNo !== c.bankAccountNo) changes.push(tr(ctx.lang, `Account: ${next.bankAccountNo ?? "removed"}`, `खाता: ${next.bankAccountNo ?? "हटाउने"}`))
                if (next.schemeNo !== c.schemeNo) changes.push(tr(ctx.lang, `Scheme no.: ${next.schemeNo ?? "removed"}`, `योजना: ${next.schemeNo ?? "हटाउने"}`))
                if (next.note !== c.note) changes.push(tr(ctx.lang, `Note: ${next.note ?? "removed"}`, `नोट: ${next.note ?? "हटाउने"}`))
                if (!changes.length) return { error: "nothing would change" }
                return writeStep(ctx, updateCustomerDef, {
                    confirm,
                    payload: next,
                    title: tr(ctx.lang, `Change ${c.name}`, `${c.name} बदल्ने`),
                    lines: changes,
                    args: { name: c.name, newName, dailyAmount, phone, bankAccountNo, schemeNo, note },
                    preview: `${c.name}: ${changes.join("; ")}`,
                })
            },
        }),
}

export const moveCustomerDef: MunshiWriteDef = {
    name: "moveCustomer",
    kind: "move_customer",
    capability: "change the route order: move a customer after or before someone, first, last or to a place number",
    isWrite: true,
    commit: async (p) => {
        await reorderCustomers(p.order as string[])
        return { ok: true, message: "route updated" }
    },
    build: (ctx) =>
        makeTool({
            description: "WRITE ACTION. Move one customer on the route. Give exactly one of after, before, or position (1 = first, -1 = last). Step 1: confirm=false. Step 2: after yes, confirm=true.",
            parameters: z.object({
                name: z.string(),
                after: z.string().optional(),
                before: z.string().optional(),
                position: z.number().optional(),
                confirm: z.boolean().optional(),
            }),
            execute: async ({ name, after, before, position, confirm }) => {
                const list = await activeCustomers(ctx)
                const m = matchName(list, name)
                if (!m.hit) return notFound(m.candidates)
                const rest = list.filter((c) => c.id !== m.hit!.id)
                let at: number
                if (after || before) {
                    const t = matchName(rest, (after ?? before)!)
                    if (!t.hit) return notFound(t.candidates)
                    at = rest.findIndex((c) => c.id === t.hit!.id) + (after ? 1 : 0)
                } else if (position) at = position < 0 ? rest.length + 1 + position : Math.min(Math.max(position - 1, 0), rest.length)
                else return { error: "say where: after someone, before someone, or a place number" }
                const order = [...rest.slice(0, at), m.hit, ...rest.slice(at)]
                const place = order.findIndex((c) => c.id === m.hit!.id) + 1
                const nb = [order[place - 2]?.name, order[place]?.name].filter(Boolean).join(" ↔ ")
                return writeStep(ctx, moveCustomerDef, {
                    confirm,
                    payload: { order: order.map((c) => c.id) },
                    title: tr(ctx.lang, `Move ${m.hit.name} to place ${place}`, `${m.hit.name} लाई ${place} नम्बरमा`),
                    lines: nb ? [nb] : [],
                    args: { name: m.hit.name, after, before, position },
                    preview: `${m.hit.name} moves to place ${place} of ${order.length}${nb ? ` (between ${nb})` : ""}`,
                })
            },
        }),
}

export const setCustomerActiveDef: MunshiWriteDef = {
    name: "setCustomerActive",
    kind: "customer_active",
    capability: "stop a customer who has left, or start a stopped customer again (their history is kept)",
    isWrite: true,
    commit: async (p) => {
        await setCustomerActive(String(p.id), Boolean(p.active))
        return { ok: true, message: p.active ? "started again" : "stopped" }
    },
    build: (ctx) =>
        makeTool({
            description: "WRITE ACTION. active=false stops a customer (off the daily list from today, history kept). active=true starts a stopped one again. Step 1: confirm=false. Step 2: after yes, confirm=true.",
            parameters: z.object({ name: z.string(), active: z.boolean(), confirm: z.boolean().optional() }),
            execute: async ({ name, active, confirm }) => {
                const m = matchName((await allCustomers(ctx)).filter((c) => c.isActive !== active), name)
                if (!m.hit) return { ...notFound(m.candidates), note: active ? "no stopped customer by that name" : "no active customer by that name" }
                return writeStep(ctx, setCustomerActiveDef, {
                    confirm,
                    payload: { id: m.hit.id, active },
                    title: active ? tr(ctx.lang, `Start ${m.hit.name} again`, `${m.hit.name} फेरि सुरु`) : tr(ctx.lang, `Stop ${m.hit.name}`, `${m.hit.name} बन्द गर्ने`),
                    lines: [active ? tr(ctx.lang, "Back on the daily list from today", "आजदेखि दैनिक सूचीमा") : tr(ctx.lang, "Off the daily list from today, history kept", "आजदेखि सूचीबाट हट्छ, पुरानो हिसाब रहन्छ")],
                    args: { name: m.hit.name, active },
                    preview: `${active ? "Start again" : "Stop"}: ${m.hit.name}`,
                })
            },
        }),
}
