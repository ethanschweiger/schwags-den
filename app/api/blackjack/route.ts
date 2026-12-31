import { env } from "cloudflare:workers"
import { deadline, expired } from "../../../lib/idle"
import { bjChange, bjView, newTable, type BJ, type BJAction } from "../../../lib/blackjack"
import type { Publish } from "../../../worker/events.ts"
const reply = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store, private" } })
export async function POST(req: Request, publish: Publish = () => {}) {
  const db = env.DB!
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return reply({ error: "Use JSON." }, 400)
  const action = (await req.json().catch(() => null)) as BJAction
  if (!action || typeof action.key !== "string" || !/^[a-f0-9]{64}$/.test(action.key))
    return reply({ error: "Invalid session." }, 400)
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await db
      .prepare("SELECT revision,state,touched FROM rooms WHERE code='BLACKJACK'")
      .first<{ revision: number; state: string; touched: number }>()
    const table: BJ = row ? JSON.parse(row.state) : newTable(),
      rev = row?.revision ?? 0
    const version = table.version ?? 0
    const now = Date.now()
    if (row && expired(row.touched) && (table.round || table.seats.length || table.dealer)) {
      // Keep revisions increasing so existing tabs discard stale events and bets.
      const empty = { ...newTable(), version: version + 1 }
      const reset = await db
        .prepare(
          "UPDATE rooms SET state=?,revision=revision+1,touched=? WHERE code='BLACKJACK' AND revision=?",
        )
        .bind(JSON.stringify(empty), now, rev)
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
            "UPDATE rooms SET state=?,revision=revision+1,touched=? WHERE code='BLACKJACK' AND revision=?",
          )
          .bind(JSON.stringify(table), touched, rev)
          .run()
      : await db
          .prepare(
            "INSERT OR IGNORE INTO rooms(code,revision,state,touched) VALUES('BLACKJACK',1,?,?)",
          )
          .bind(JSON.stringify(table), touched)
          .run()
    if (result.meta.changes) {
      publish({ game: "blackjack", table: table, touched })
      return reply(current())
    }
  }
  return reply({ error: "Table busy. Try again." }, 409)
}
