import { env } from "cloudflare:workers"
import {
  available,
  change,
  create,
  Invalid,
  member,
  tick,
  view,
  watch,
  type Command,
  type Room,
} from "../../../lib/engine"
import { IDLE_MS, IDLE_MINUTES, deadline, expired } from "../../../lib/idle"
import { randomIndex } from "../../../lib/cards"

import type { Publish } from "../../../worker/events.ts"

export const active = "json_extract(state,'$.single')=1 AND json_extract(state,'$.closed')=0"
// A stale read must never delete a table where somebody just acted.
type Saved = { code: string; revision: number; touched: number }
export async function removeExpired(db: D1Database, row: Saved, publish: Publish) {
  const hit = await db
    .prepare(
      "DELETE FROM rooms WHERE code=? AND revision=? AND touched<=? AND json_extract(state,'$.closed')=0",
    )
    .bind(row.code, row.revision, Date.now() - IDLE_MS)
    .run()
  if (hit.meta.changes) publish({ game: "expired", code: row.code })
  return hit.meta.changes > 0
}

async function lobbyCode(db: D1Database, publish: Publish) {
  for (let i = 0; i < 6; i++) {
    const row = await db
      .prepare("SELECT code,revision,touched FROM rooms WHERE " + active + " LIMIT 1")
      .first<Saved>()
    if (!row) return ""
    if (!expired(row.touched)) return row.code
    await removeExpired(db, row, publish)
  }
  throw new Invalid("Lobby changed. Refresh to try again.")
}
async function owner(token?: string) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return false
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))
  const digest = [...new Uint8Array(hash)].map((v) => v.toString(16).padStart(2, "0")).join("")
  return digest === env.HOST_SHA256 || digest === env.SECONDARY_HOST_SHA256
}
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
const code = () => Array.from({ length: 6 }, () => alphabet[randomIndex(alphabet.length)]).join("")
const send = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store, private" } })

export async function POST(req: Request, publish: Publish = () => {}) {
  try {
    const db = env.DB!
    if (!req.headers.get("content-type")?.startsWith("application/json"))
      return send({ error: "JSON required." }, 400)
    const raw = await req.text()
    if (raw.length > 6500) throw new Invalid("Request too large.")
    const b = JSON.parse(raw) as Command
    if (!b || typeof b.key !== "string" || !/^[0-9a-f]{64}$/.test(b.key))
      throw new Invalid("Invalid seat key.")
    if (b.type === "lobby") {
      return send({ code: await lobbyCode(db, publish), hostAllowed: await owner(b.owner) })
    }
    if (b.type === "create") {
      if (!(await owner(b.owner)))
        throw new Invalid("Open the private host shortcut to start a game.")
      // Hosting works even if the previous table went idle while nobody was online.
      if (await lobbyCode(db, publish))
        throw new Invalid("A table is already open. Refresh to join it.")
      for (let i = 0; i < 4; i++) {
        const r = { ...create(code(), b.key, b.name, b.config), single: 1 }
        if (b.avatar) change(r, { ...b, type: "avatar" })
        const touched = Date.now()
        const hit = await db
          .prepare(
            "INSERT OR IGNORE INTO rooms(code,revision,state,touched) SELECT ?,1,?,? WHERE NOT EXISTS (SELECT 1 FROM rooms WHERE " +
              active +
              ")",
          )
          .bind(r.code, JSON.stringify(r), touched)
          .run()
        if (hit.meta.changes) {
          publish({ game: "poker", room: r, rev: 1, touched, created: true })
          return send({ ...view(r, b.key, 1), idleUntil: deadline(touched) })
        }
      }
      throw new Invalid("A table is already open. Refresh to join it.")
    }
    if (!/^[A-Z2-9]{6}$/.test(b.code)) throw new Invalid("Enter a valid six-character code.")
    for (let i = 0; i < 6; i++) {
      const row = await db
        .prepare("SELECT code,revision,state,touched FROM rooms WHERE code=?")
        .bind(b.code)
        .first<Saved & { state: string }>()
      if (!row) return send({ error: "No table found with that code." }, 404)
      const r = JSON.parse(row.state) as Room,
        rev = row.revision
      if (r.closed) throw new Invalid("This table has closed.")
      if (expired(row.touched)) {
        if (!(await removeExpired(db, row, publish))) continue
        return send(
          { error: "This table has closed. It was idle for " + IDLE_MINUTES + " minutes." },
          410,
        )
      }
      // Watching never refreshes activity or changes a live game.
      if (b.type === "watch")
        return send({ ...watch(r, rev, b.rev), idleUntil: deadline(row.touched) })
      if (
        b.type === "restore" &&
        (await owner(b.owner)) &&
        (r as Room & { single?: number }).single === 1
      ) {
        r.players[0].key = b.key
        const saved = await db
          .prepare("UPDATE rooms SET state=?,revision=revision+1 WHERE code=? AND revision=?")
          .bind(JSON.stringify(r), b.code, rev)
          .run()
        if (saved.meta.changes) {
          publish({ game: "poker", room: r, rev: rev + 1, touched: row.touched })
          return send({ ...view(r, b.key, rev + 1), idleUntil: deadline(row.touched) })
        }
        continue
      }
      if (b.type !== "join" && b.type !== "seats") member(r, b.key)
      if (b.type === "seats")
        return send({ open: available(r), cap: r.next.game === "Hold’em" ? 9 : 6 })
      const repeatJoin = b.type === "join" && r.players.some((p) => p.key === b.key)
      const advanced = tick(r, b.key)
      if (!advanced) {
        if (b.type === "sync")
          return send(
            b.rev === rev
              ? { same: true, now: Date.now() }
              : { ...view(r, b.key, rev), idleUntil: deadline(row.touched) },
          )
        if (
          ["stacks", "config", "pause"].includes(b.type) &&
          b.num !== undefined &&
          b.num !== r.num
        )
          throw new Invalid("Table changed. Check your edits and retry.")
        // Membership was checked above. A keep request only renews the deadline.
        if (b.type !== "keep") change(r, b)
      }
      const touched = advanced || repeatJoin ? row.touched : Date.now()
      const result = await db
        .prepare(
          "UPDATE rooms SET state=?,revision=revision+1,touched=? WHERE code=? AND revision=?",
        )
        .bind(JSON.stringify(r), touched, b.code, rev)
        .run()
      if (!result.meta.changes) continue
      publish({ game: "poker", room: r, rev: rev + 1, touched })
      if (advanced && b.type !== "sync") continue
      if (b.type === "leave" || b.type === "close") return send({ left: true })
      return send({ ...view(r, b.key, rev + 1), idleUntil: deadline(touched) })
    }
    return send({ error: "Table busy. Retry your action." }, 409)
  } catch (e) {
    if (e instanceof Invalid || e instanceof SyntaxError)
      return send({ error: e instanceof Invalid ? e.message : "Invalid data." }, 400)
    console.error("Table request failed", e instanceof Error ? e.message : "Internal error")
    return send({ error: "Table temporarily unavailable. Please retry." }, 500)
  }
}
