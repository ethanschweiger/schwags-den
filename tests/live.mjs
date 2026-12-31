import assert from "node:assert/strict"
import { defaultConfig as config } from "../lib/shared.ts"
const url = process.argv[2] || "http://127.0.0.1:5173"
assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/, "Use an isolated local test instance")
const keys = Array.from(
  { length: 7 },
  () => crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", ""),
)
let code = ""
async function rpc(i, type, params = {}, bad = false) {
  const res = await fetch(url + "/api/table", {
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type, code, key: keys[i], ...params }),
  })
  const data = await res.text()
  if (res.ok === bad) throw Error("Unexpected " + res.status + " for " + type)
  return JSON.parse(data)
}
const owner = process.env.TEST_OWNER
await rpc(0, "create", { config, name: "Guest" }, true)
let r = await rpc(0, "create", { owner, config: { ...config, game: "PLO6" }, name: "Host" })
code = r.code
assert.deepEqual((await rpc(2, "lobby")).rooms, [])
assert.ok(
  (await rpc(0, "lobby", { owner })).rooms.some((room) => room.code === code && !room.closed),
)
const guests = await Promise.all([1, 2, 3, 4, 5].map((i) => rpc(i, "join", { name: "Guest" + i })))
await rpc(6, "join", { name: "Full" }, true)
const index = new Map([r, ...guests].map((x, i) => [x.me, i]))
r = await rpc(0, "sync")
assert.equal(r.players.length, 6)
r = await rpc(0, "stacks", {
  stacks: Object.fromEntries(r.players.map((p) => [p.id, 305])),
  rev: r.rev,
})
r = await rpc(0, "deal", { num: 0 })
const other = await rpc(1, "sync")
assert.equal(other.hand.seats.filter((s) => s.cards[0] !== -1).length, 1)
assert.equal(JSON.stringify(other).includes(keys[0]), false)
r = await rpc(1, "show", { num: 1, index: 2 })
r = await rpc(0, "sync")
assert.equal(r.hand.seats.find((s) => s.id === other.me).cards.filter((c) => c >= 0).length, 1)
await rpc(1, "hide", { num: 1, index: 2 })
r = await rpc(0, "sync")
assert.ok(r.hand.seats.find((s) => s.id === other.me).cards.every((c) => c === -1))
await rpc(1, "void", { num: 1 }, true)
let ll = 0
while (r.hand.phase === "play") {
  const i = index.get(r.hand.actor),
    a = await rpc(i, "sync")
  const l = a.hand.legal
  r = await rpc(i, "act", {
    seq: a.hand.seq,
    num: 1,
    kind: l.raise ? "raise" : l.call ? "call" : "check",
    target: l.max,
  })
  assert.ok(++ll < 30)
}
assert.equal(r.hand.phase, "run")
await rpc(1, "run", { target: 2, num: 1 }, true)
r = await rpc(0, "run", { target: 2, num: 1 })
assert.equal(r.hand.boards.length, 2)
assert.equal(
  r.players.reduce((a, p) => a + p.stack, 0),
  1830,
)
assert.equal(
  r.players.reduce((a, p) => a + p.stats.net, 0),
  0,
)
r = await rpc(0, "kick", { id: guests[2].me })
await rpc(3, "sync", {}, true)
await rpc(0, "close")
await rpc(1, "sync", {}, true)
console.log(
  "PASS 6 clients, concurrent joins, capacity, host-only commands, PLO6 privacy, reveal, all-in, run twice, exact decimal stacks, kick, close",
)
