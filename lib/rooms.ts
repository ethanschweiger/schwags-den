// Disjoint formats keep a valid code from ever selecting the other game's row.
export const DEFAULT_BLACKJACK = "BLACKJACK"
export const pokerCode = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Z2-9]{6}$/.test(value)
export const blackjackCode = (value: unknown): value is string =>
  typeof value === "string" && /^B[A-Z2-9]{6}$/.test(value)
export const roomPath = (code: string) =>
  blackjackCode(code) ? "/blackjack?room=" + code : "/?room=" + code
export type Listing = { code: string; closed: number; touched: number }
export type Directory = { hostAllowed: boolean; rooms: Listing[] }
