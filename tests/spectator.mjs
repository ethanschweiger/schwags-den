import assert from "node:assert/strict"
import { test } from "node:test"
import { available, change, create, view, watch } from "../lib/engine.ts"
import { defaultConfig } from "../lib/shared.ts"

const makeRoom = (game = defaultConfig.game) =>
  create("ABCDEF", "key-host", "Host", { ...defaultConfig, game })
const join = (room, position, name) =>
  change(room, { type: "join", key: "key-" + name, name, position })
function start(room) {
  change(room, {
    type: "stacks",
    key: "key-host",
    stacks: Object.fromEntries(room.players.map((p) => [p.id, 5000])),
  })
  change(room, { type: "deal", key: "key-host", num: room.num })
}

test("watching a live hand is read-only and only exposes public cards and table data", () => {
  const room = makeRoom("PLO6")
  join(room, 3, "Jo")
  start(room)
  const host = room.players[0]
  change(room, { type: "show", key: host.key, num: 1, index: 2 })
  change(room, { type: "chat", key: host.key, text: "Players only" })
  change(room, { type: "stacks", key: host.key, stacks: { [host.id]: 7654 } })
  room.history.push("Past hand")
  room.hostSeen = 0
  const before = structuredClone(room)
  const v = watch(room, 9)
  assert.equal(v.me, "")
  assert.equal(v.spectator, true)
  assert.deepEqual(v.openPositions, [1, 2, 4, 5])
  assert.equal(v.hand.legal, null)
  assert.ok(!("deck" in v.hand))
  for (const seat of v.hand.seats) {
    const real = room.hand.seats.find((s) => s.id === seat.id)
    assert.deepEqual(
      seat.cards,
      real.cards.map((c, i) => (seat.id === host.id && i === 2 ? c : -1)),
    )
    assert.deepEqual(seat.descriptions, [])
  }
  for (const field of ["log", "history", "chat", "ledger", "netLedger"])
    assert.deepEqual(v[field], [])
  assert.ok(v.players.every((p) => p.stats === null && p.queued === null && !("key" in p)))
  assert.ok(!JSON.stringify(v).includes("key-"))
  assert.equal(watch(room, 9, 9).same, true)
  assert.equal(watch(room, 10, 9).rev, 10)
  assert.throws(() => change(room, { type: "sit", key: "watcher" }), /no longer seated/)
  assert.throws(() => view(room, "watcher", 9), /no longer seated/)
  assert.deepEqual(room, before)
  const seated = view(room, host.key, 9)
  assert.equal(seated.spectator, false)
  assert.deepEqual(seated.openPositions, v.openPositions)
  assert.equal(seated.players[0].queued, 7654)
  assert.equal(seated.chat[0].text, "Players only")
})

test("a claimed chair is rechecked on join, and a racing viewer can choose another one", () => {
  const room = makeRoom()
  assert.equal(watch(room, 1).openPositions.length, 8)
  join(room, 7, "Jo")
  assert.throws(() => join(room, 7, "Pat"), /seat is taken/)
  assert.throws(() => join(room, 9, "Pat"), /seat is taken/)
  assert.equal(room.players.length, 2)
  assert.equal(watch(room, 2).openPositions.includes(7), false)
  join(room, 2, "Pat")
  join(room, 2, "Pat")
  assert.deepEqual(
    room.players.map((p) => p.position),
    [0, 7, 2],
  )
  assert.equal(view(room, "key-Pat", 3).me, room.players[2].id)
})

test("mid-hand joins never receive hole cards or a turn and can play the next deal", () => {
  const room = makeRoom()
  join(room, 5, "Jo")
  start(room)
  const hand = structuredClone(room.hand)
  join(room, 3, "Alex")
  assert.deepEqual(room.hand, hand)
  const state = view(room, "key-Alex", 3)
  assert.equal(state.hand.legal, null)
  assert.ok(state.hand.seats.every((s) => s.cards.every((c) => c === -1)))
  assert.ok(!state.hand.seats.some((s) => s.id === state.me))
  assert.ok(!watch(room, 3).openPositions.includes(3))
  change(room, { type: "void", key: "key-host", num: 1 })
  start(room)
  assert.ok(room.hand.seats.some((s) => s.id === state.me))
})

test("a full table can be watched and departing players' chairs reopen when their hand ends", () => {
  const room = makeRoom("PLO4")
  for (let i = 1; i < 6; i++) join(room, i, "P" + i)
  start(room)
  assert.deepEqual(watch(room, 1).openPositions, [])
  assert.throws(() => join(room, 3, "New"), /full/)
  change(room, { type: "leave", key: "key-P3" })
  assert.deepEqual(available(room), [])
  assert.throws(() => join(room, 3, "New"), /full/)
  while (room.hand.phase === "play") {
    const h = room.hand
    const key = room.players.find((p) => p.id === h.seats[h.actor].id).key
    change(room, { type: "act", key, kind: "fold", seq: h.seq, num: h.num })
  }
  assert.equal(room.hand.phase, "done")
  assert.deepEqual(watch(room, 2).openPositions, [3])
  join(room, 3, "New")
  assert.deepEqual(watch(room, 3).openPositions, [])
  change(room, { type: "close", key: "key-host" })
  assert.throws(() => watch(room, 4, 4), /has closed/)
})
