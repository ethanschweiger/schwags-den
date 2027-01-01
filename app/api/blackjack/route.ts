import { env } from "cloudflare:workers"
import { deadline, expired } from "../../../lib/idle.ts"
import { bjChange, bjView, newTable, type BJ, type BJAction } from "../../../lib/blackjack.ts"
import { owner } from "../../../worker/directory.ts"
import { DEFAULT_BLACKJACK, blackjackCode } from "../../../lib/rooms.ts"
import type { Publish } from "../../../worker/events.ts"
const reply = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store, private" } })
export async function POST(req: Request, publish: Publish = () => {}, code = DEFAULT_BLACKJACK) {
  const db = env.DB!
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return reply({ error: "Use JSON." }, 400)
  const action = (await req.json().catch(() => null)) as BJAction & { owner?: string }
  if (!action || typeof action.key !== "string" || !/^[a-f0-9]{64}$/.test(action.key))
    return reply({ error: "Invalid session." }, 400)
  const named = code !== DEFAULT_BLACKJACK
  if (named && !blackjackCode(code)) return reply({ error: "Invalid blackjack code." }, 400)
  if (action.type === "create") {
    if (!named || !(await owner(action.owner)))
      return reply({ error: "Host access required." }, 403)
    const table = newTable()
    const touched = Date.now()
    const hit = await db
      .prepare("INSERT OR IGNORE INTO rooms(code,revision,state,touched) VALUES(?,1,?,?)")
      .bind(code, JSON.stringify(table), touched)
      .run()
    if (!hit.meta.changes) return reply({ error: "Room code in use." }, 409)
    publish({ game: "blackjack", table, touched })
    return reply({ code })
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await db
      .prepare("SELECT revision,state,touched FROM rooms WHERE code=?")
      .bind(code)
      .first<{ revision: number; state: string; touched: number }>()
    if (named && !row) return reply({ error: "No blackjack table with that code." }, 404)
    const table: BJ = row ? JSON.parse(row.state) : newTable(),
      rev = row?.revision ?? 0
    const version = table.version ?? 0
    const now = Date.now()
    if (named && row && expired(row.touched)) {
      const removed = await db
        .prepare("DELETE FROM rooms WHERE code=? AND revision=?")
        .bind(code, rev)
        .run()
      if (!removed.meta.changes) continue
      publish({ game: "expired", code })
      return reply({ error: "This blackjack table expired." }, 410)
    }
    if (row && expired(row.touched) && (table.round || table.seats.length || table.dealer)) {
      // Keep revisions increasing so existing tabs discard stale events and bets.
      const empty = { ...newTable(), version: version + 1 }
      const reset = await db
        .prepare(
          "UPDATE rooms SET state=?,revision=revision+1,touched=? WHERE code=? AND revision=?",
        )
        .bind(JSON.stringify(empty), now, code, rev)
        .run()
      if (!reset.meta.changes) continue
      publish({ game: "blackjack", table: empty, touched: now, cleared: true })
      if (action.type === "player" || action.type === "dealer") continue
      return reply({ ...bjView(empty, action.key, empty.version), now, cleared: true })
    }
    const touched = action.type === "sync" && row ? row.touched : now
    const current = () => ({
      ...bjView(table, action.key, table.version ?? 0),
      idleUntil: deadline(touched),
      now,
    })
    if (!["sync", "player", "dealer"].includes(action.type) && action.rev !== version)
      return reply({ error: "Table changed. Try again." }, 409)
    try {
      if (!bjChange(table, action, now)) return reply(current())
    } catch (error) {
      return reply({ error: error instanceof Error ? error.message : "Action unavailable." }, 400)
    }
    if (action.type !== "sync") table.version = version + 1
    const result = row
      ? await db
          .prepare(
            "UPDATE rooms SET state=?,revision=revision+1,touched=? WHERE code=? AND revision=?",
          )
          .bind(JSON.stringify(table), touched, code, rev)
          .run()
      : await db
          .prepare("INSERT OR IGNORE INTO rooms(code,revision,state,touched) VALUES(?,1,?,?)")
          .bind(code, JSON.stringify(table), touched)
          .run()
    if (result.meta.changes) {
      publish({ game: "blackjack", table, touched })
      return reply(current())
    }
  }
  return reply({ error: "Table busy. Try again." }, 409)
}
