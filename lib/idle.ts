// The room's touched column records the last deliberate action. Presence
// heartbeats, automatic deals and viewers must not extend a session.
export const IDLE_MINUTES = 30
export const IDLE_MS = IDLE_MINUTES * 60_000
export const WARNING_MS = 5 * 60_000
export const expired = (touched: number, now = Date.now()) => now - touched >= IDLE_MS
export const deadline = (touched: number) => touched + IDLE_MS
