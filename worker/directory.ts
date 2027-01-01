import { env } from "cloudflare:workers"
import { randomIndex } from "../lib/cards.ts"
import { IDLE_MS } from "../lib/idle.ts"
import { type Listing, DEFAULT_BLACKJACK } from "../lib/rooms.ts"

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
export const newCode = (blackjack = false) =>
  (blackjack ? "B" : "") +
  Array.from({ length: 6 }, () => alphabet[randomIndex(alphabet.length)]).join("")

export async function owner(token?: string) {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return false
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))
  const digest = [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
  return digest === env.HOST_SHA256 || digest === env.SECONDARY_HOST_SHA256
}

export async function directory(token?: string) {
  const hostAllowed = await owner(token)
  // Never let a public lobby request enumerate invite codes, names or seat data.
  const rooms = hostAllowed
    ? (
        await env.DB.prepare(
          "SELECT code, touched, COALESCE(json_extract(state,'$.closed'),0) AS closed FROM rooms WHERE code<>? AND (touched>? OR json_extract(state,'$.closed')=1) ORDER BY touched DESC,code",
        )
          .bind(DEFAULT_BLACKJACK, Date.now() - IDLE_MS)
          .all<Listing>()
      ).results
    : []
  return { code: "", hostAllowed, rooms }
}
