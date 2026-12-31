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
  const b = (await req.json().catch(() => null)) as BJAction
  if (!b || typeof b.key !== "string" || !/^[a-f0-9]{64}$/.test(b.key))
    return reply({ error: "Invalid session." }, 400)
  for (let n = 0; n < 6; n++) {
    const row = await db
      .prepare("SELECT revision,state,touched FROM rooms WHERE code='BLACKJACK'")
      .first<{ revision: number; state: string; touched: number }>()
    const t: BJ = row ? JSON.parse(row.state) : newTable(),
      rev = row?.revision ?? 0
    const version = t.version ?? 0
    const now = Date.now()
    if (row && expired(row.touched) && (t.round || t.seats.length || t.dealer)) {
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
      if (b.type === "player" || b.type === "dealer") continue
      return reply({ ...bjView(empty, b.key, empty.version), now, cleared: true })
    }
    const touched = b.type === "sync" && row ? row.touched : now
    const current = () => ({
      ...bjView(t, b.key, t.version ?? 0),
      idleUntil: deadline(touched),
      now,
    })
    if (!["sync", "player", "dealer"].includes(b.type) && b.rev !== version)
      return reply({ error: "Table changed. Try again." }, 409)
    try {
      if (!bjChange(t, b, now)) return reply(current())
    } catch (e) {
      return reply({ error: e instanceof Error ? e.message : "Action unavailable." }, 400)
    }
    if (b.type !== "sync") t.version = version + 1
    const result = row
      ? await db
          .prepare(
            "UPDATE rooms SET state=?,revision=revision+1,touched=? WHERE code='BLACKJACK' AND revision=?",
          )
          .bind(JSON.stringify(t), touched, rev)
          .run()
      : await db
          .prepare(
            "INSERT OR IGNORE INTO rooms(code,revision,state,touched) VALUES('BLACKJACK',1,?,?)",
          )
          .bind(JSON.stringify(t), touched)
          .run()
    if (result.meta.changes) {
      publish({ game: "blackjack", table: t, touched })
      return reply(current())
    }
  }
  return reply({ error: "Table busy. Try again." }, 409)
}
