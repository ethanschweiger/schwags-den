import { test } from "node:test"
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { readFileSync } from "node:fs"

const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === "cloudflare:workers")
      return { shortCircuit: true, url: "data:text/javascript,export const env={}" }
    return next(id.startsWith(".") && !id.endsWith(".ts") ? id + ".ts" : id, context)
  },
})
const { default: worker } = await import("../worker/index.ts")
const { nextDeadline } = await import("../worker/room.ts")

const services = {
  CARD_ROOMS: {
    getByName(game) {
      return { fetch: () => new Response(game) }
    },
  },
}
hooks.deregister()

function request(path, method = "POST", headers = {}) {
  return worker.fetch(
    new Request("https://test.invalid" + path, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: method === "POST" ? "{}" : undefined,
    }),
    services,
  )
}

test("Worker rejects unknown routes and unsafe API requests", async () => {
  assert.equal((await request("/api/other")).status, 404)
  for (const path of ["/api/table", "/api/blackjack"]) {
    const get = await request(path, "GET")
    assert.equal(get.status, 405)
    assert.equal(get.headers.get("Allow"), "GET, POST")
    assert.equal((await request(path, "POST", { Origin: "https://other.invalid" })).status, 403)
    assert.equal((await request(path, "POST", { "Content-Length": "33000" })).status, 413)
    assert.equal(
      (await request(path, "GET", { Upgrade: "websocket", Origin: "https://unrelated.invalid" }))
        .status,
      403,
    )
    const invalid = await request(path, "POST", { Origin: "https://test.invalid" })
    assert.equal(invalid.status, 400)
    assert.match(invalid.headers.get("Cache-Control"), /no-store/)
    assert.match((await invalid.json()).error, /Invalid (seat key|session)/)
  }
})

test("local config exposes only build output and reserves API paths for the Worker", () => {
  const config = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"))
  assert.equal(config.workers_dev, false)
  assert.equal(config.preview_urls, false)
  assert.equal(config.assets.directory, "./dist")
  assert.equal(config.assets.not_found_handling, "single-page-application")
  assert.deepEqual(config.assets.run_worker_first, ["/api", "/api/*"])
  assert.equal(config.d1_databases[0].binding, "DB")
  assert.equal(config.d1_databases[0].database_id, "00000000-0000-4000-8000-000000000000")
})

test("poker alarms prioritize turn, auto-deal, host absence, idle and close", () => {
  const now = 100000
  const room = { hand: { until: now + 5000 }, hostSeen: now, auto: 0 }
  const frame = { game: "poker", room, touched: now }
  assert.equal(nextDeadline(frame, now), now + 5000)
  room.hand.until = 0
  room.auto = now + 2500
  assert.equal(nextDeadline(frame, now), now + 2500)
  room.auto = 0
  assert.equal(nextDeadline(frame, now), now + 16001)
  room.pause = "Paused by host"
  assert.equal(nextDeadline(frame, now), now + 1800000)
  room.closed = true
  assert.equal(nextDeadline(frame, now), null)
  assert.equal(nextDeadline({ game: "expired", code: "ABCDEF" }, now), null)
})

test("blackjack alarms advance past away notices and stop on empty tables", () => {
  const now = 30000
  const table = { seats: [{ seen: now }], dealer: null, round: 0, phase: "bets" }
  const frame = { game: "blackjack", table, touched: now }
  assert.equal(nextDeadline(frame, now), now + 35001)
  assert.equal(nextDeadline(frame, now + 35001), now + 180000)
  table.dealer = { seen: now }
  assert.equal(nextDeadline(frame, now + 35001), now + 90001)
  table.seats = []
  table.dealer = null
  assert.equal(nextDeadline(frame, now), null)
})

test("upgrades select exactly one compatible object and reserve the default blackjack name", async () => {
  const upgrade = (path) => request(path, "GET", { Upgrade: "websocket" })
  for (const [path, expected] of [
    ["/api/table?room=ABC234", "ABC234"],
    ["/api/table?room=DEF567", "DEF567"],
    ["/api/blackjack?room=BABC234", "BABC234"],
    ["/api/blackjack", "blackjack"],
  ])
    assert.equal(await (await upgrade(path)).text(), expected)
  for (const path of [
    "/api/table",
    "/api/table?room=ABC234&room=DEF567",
    "/api/table?room=BABC234",
    "/api/blackjack?room=ABC234",
    "/api/blackjack?room=",
  ])
    assert.equal((await upgrade(path)).status, 400)
  assert.equal((await upgrade("/recover-alarm?room=ABC234")).status, 404)
})
