import "server-only"
import { findCustomersDef, getCustomerDef, getRouteDef, getTodayStatusDef } from "./collection/collection-reads"
import { getCustomerHistoryDef, getDayDef, getDuesDef, getMonthTotalDef, getRecentDaysDef } from "./collection/collection-history"
import { addCustomerDef, closeDayDef, markPaymentDef, markRemainingDef, reopenDayDef } from "./collection/collection-writes"
import { moveCustomerDef, setCustomerActiveDef, updateCustomerDef } from "./collection/customer-writes"
import { getCashDifferencesDef, settleCashDifferenceDef } from "./collection/cash-differences"
import { calculateInterestDef, convertDateDef, getBankDeadlineDef, getSettingsDef, getSummaryDef } from "./general/general-reads"
import { addHolidayDef, removeHolidayDef } from "./general/general-writes"
import { getCashInHandDef, getLoanDef, getLoansDef } from "./lending/lending-reads"
import { addLoanDef, addRepaymentDef, closeLoanDef, removeRepaymentDef } from "./lending/lending-writes"
import { getRechargeDef } from "./recharge/recharge-reads"
import { rechargeBuyDef, rechargeCountDef, rechargePaidBackDef, rechargeSellDef, rechargeUndoDef } from "./recharge/recharge-writes"
import type { BuiltTool, MunshiToolContext, MunshiToolDef, MunshiWriteDef } from "./types"

/** Every Munshi tool. Add new ones here; the prompt's capability list is derived from this. */
export const MUNSHI_TOOLS: MunshiToolDef[] = [
    // collection: reads
    getTodayStatusDef,
    getRouteDef,
    getCustomerDef,
    findCustomersDef,
    getDuesDef,
    getDayDef,
    getRecentDaysDef,
    getMonthTotalDef,
    getCustomerHistoryDef,
    // collection: writes
    markPaymentDef,
    markRemainingDef,
    closeDayDef,
    reopenDayDef,
    addCustomerDef,
    updateCustomerDef,
    moveCustomerDef,
    setCustomerActiveDef,
    getCashDifferencesDef,
    settleCashDifferenceDef,
    // general
    getSummaryDef,
    getBankDeadlineDef,
    getSettingsDef,
    convertDateDef,
    calculateInterestDef,
    addHolidayDef,
    removeHolidayDef,
    // lending
    getLoansDef,
    getLoanDef,
    getCashInHandDef,
    addLoanDef,
    addRepaymentDef,
    closeLoanDef,
    removeRepaymentDef,
    // recharge
    getRechargeDef,
    rechargeSellDef,
    rechargeBuyDef,
    rechargeCountDef,
    rechargePaidBackDef,
    rechargeUndoDef,
]

export const WRITE_DEFS = MUNSHI_TOOLS.filter((d): d is MunshiWriteDef => d.isWrite)

export function buildTools(ctx: MunshiToolContext): Record<string, BuiltTool> {
    return Object.fromEntries(MUNSHI_TOOLS.map((d) => [d.name, d.build(ctx)]))
}

export function capabilityList(): string {
    return MUNSHI_TOOLS.map((d) => `- ${d.capability}${d.isWrite ? " (needs his confirmation)" : ""}`).join("\n")
}
