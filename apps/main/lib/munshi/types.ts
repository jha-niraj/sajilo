export type ProposalKind =
    | "mark_payment"
    | "mark_many"
    | "close_day"
    | "reopen_day"
    | "add_customer"
    | "update_customer"
    | "move_customer"
    | "customer_active"
    | "add_holiday"
    | "remove_holiday"
    | "add_loan"
    | "add_repayment"
    | "close_loan"
    | "remove_repayment"
    | "recharge_sale"
    | "recharge_buy"
    | "recharge_count"
    | "recharge_payback"
    | "recharge_undo"
    | "settle_cash"

/** An action Munshi wants to take. Nothing changes until he confirms it on screen (or says yes). */
export interface Proposal {
    id: string
    kind: ProposalKind
    title: string
    lines: string[]
    payload: Record<string, unknown>
    /** The tool call that made this card, replayed with confirm=true when he says yes */
    call: { tool: string; args: Record<string, unknown> }
    status: "pending" | "done" | "cancelled" | "failed"
}

export interface MunshiMessage {
    id: string
    role: "user" | "assistant"
    content: string
    proposals?: Proposal[]
    at: number
    /** Spoken in Talk mode (shown with a small mic in the chat) */
    via?: "voice"
}

export interface MunshiConversationSummary {
    id: string
    title: string
    messageCount: number
    updatedAt: string
}

export interface MunshiTurnResult {
    reply: string
    proposals: Proposal[]
    /** Proposals confirmed by voice ("yes") during this turn */
    resolved: { id: string; status: Proposal["status"] }[]
    heard?: string
    audio?: string | null
    error?: "no_llm" | "no_speech" | "failed"
}

/** One line of the streamed chat reply (POST /api/munshi with JSON) */
export type MunshiStreamFrame =
    | { type: "text"; delta: string }
    /** Talk mode: one sentence of the reply as mp3 (base64), in order */
    | { type: "audio"; audio: string }
    | { type: "done"; result: Omit<MunshiTurnResult, "heard" | "audio" | "error"> }
    | { type: "error" }
