// Run explicitly against an empty, disposable local instance. Never log frames.
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { once } from "node:events"
import { defaultConfig } from "../lib/shared.ts"

const base = (process.argv[2] ?? "ws://127.0.0.1:5173").replace(/^http:/, "ws:")
assert.ok(/^ws:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base), "Use a disposable loopback server")
const owner = process.env.TEST_OWNER
assert.ok(/^[a-f0-9]{64}$/.test(owner ?? ""), "Set TEST_OWNER to a local test key")
const sockets = new Set(),
  secrets = new Set([owner])
const fresh = () => randomBytes(32).toString("hex")

async function post(type, fields = {}, game = "table", expected = 200) {
  const response = await fetch(base.replace("ws:", "http:") + "/api/" + game, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key: fresh(), type, ...fields }),
    redirect: "error",
  })
  assert.equal(response.status, expected)
  return response.json()
}
async function connect(game = "table", key = fresh(), code = "") {
  const ws = new WebSocket(base + "/api/" + game + (code ? "?room=" + code : ""))
  sockets.add(ws)
  secrets.add(key)
  // Broadcasts may arrive before the initiating peer receives its own reply.
  const inbox = []
  let id = 0,
    failure,
    signal = Promise.withResolvers()
  function notify() {
    signal.resolve()
    signal = Promise.withResolvers()
  }
  ws.addEventListener("message", ({ data }) => {
    if (typeof data !== "string" || Array.from(secrets).some((secret) => data.includes(secret))) {
      failure = new Error("Unexpected binary frame or exposed credential")
    } else {
      try {
        inbox.push(JSON.parse(data))
      } catch {
        failure = new Error("Malformed WebSocket frame")
      }
    }
    notify()
  })
  ws.addEventListener("close", () => {
    sockets.delete(ws)
    notify()
  })
  await once(ws, "open", { signal: AbortSignal.timeout(10000) })

  async function receive(matches, label) {
    const limit = AbortSignal.timeout(8000)
    limit.addEventListener("abort", notify, { once: true })
    try {
      while (true) {
        if (failure) throw failure
        const i = inbox.findIndex(matches)
        if (i !== -1) return inbox.splice(i, 1)[0]
        if (limit.aborted || ws.readyState !== WebSocket.OPEN)
          throw Error("Missing " + game + " " + label)
        await signal.promise
      }
    } finally {
      limit.removeEventListener("abort", notify)
    }
  }
  return {
    assertQuiet() {
      if (failure) throw failure
      assert.equal(inbox.length, 0, "Unexpected broadcast in another room")
    },
    async call(type, fields = {}, expected = 200) {
      const seq = ++id
      ws.send(JSON.stringify({ id: seq, body: { type, key, ...fields } }))
      const reply = await receive((m) => m.id === seq, type + " reply")
      assert.ok(reply.status === expected, game + " " + type + " failed")
      return reply.body
    },
    async event(name, match = () => true) {
      return (await receive((m) => m.event === name && match(m.body), name + " push")).body
    },
    ping() {
      ws.send(JSON.stringify({ event: "ping" }))
    },
    close() {
      ws.close()
    },
  }
}

function checkHand(state, me) {
  assert.ok(state.me === me && state.spectator === !me)
  assert.ok(state.hand.seats.length === 2 && !("deck" in state.hand))
  for (const seat of state.hand.seats) {
    assert.ok(seat.cards.length === 2)
    assert.ok(
      seat.cards.every((c) =>
        seat.id === me ? Number.isInteger(c) && c >= 0 && c < 52 : c === -1,
      ),
    )
  }
  if (!me) assert.ok(!state.hand.legal && !state.chat.length && !state.history.length)
}

async function poker() {
  const key = fresh(),
    guestKey = fresh()
  const initial = await post("lobby")
  assert.ok(!initial.code && !initial.hostAllowed)
  const before = await post("lobby", { owner })
  assert.ok(before.hostAllowed && !before.rooms.length, "Requires an empty poker lobby")
  const table = await post("create", {
    key,
    owner,
    name: "Host",
    config: { ...defaultConfig, timer: 5 },
  })
  const { code } = table
  const host = await connect("table", key, code),
    viewer = await connect("table", fresh(), code),
    guest = await connect("table", guestKey, code)
  let closed = false
  try {
    await host.call("sync", { code })
    host.ping()
    await host.event("pong")
    assert.deepEqual((await post("lobby")).rooms, [])
    assert.ok(
      (await post("lobby", { owner })).rooms.some((room) => room.code === code && !room.closed),
    )
    const watching = await viewer.call("watch", { code })
    assert.ok(watching.spectator && watching.openPositions.includes(4))
    assert.ok((await guest.call("watch", { code })).spectator)
    const seat = await guest.call("join", { code, name: "Guest", position: 4 })
    assert.ok(seat.me && !seat.spectator && seat.me !== table.me)
    const joined = await host.event("state", (s) => s.players.length === 2)
    assert.ok(joined.players.some((p) => p.id === seat.me && p.position === 4))
    const stacks = { [table.me]: 10000, [seat.me]: 10000 }
    const ready = await host.call("stacks", { code, stacks, rev: joined.rev })
    await guest.event("state", (s) => s.funded === 2)
    const dealt = await host.call("deal", { code, num: ready.num })
    checkHand(dealt, table.me)
    const pushed = await guest.event("state", (s) => s.hand?.num === dealt.num)
    checkHand(pushed, seat.me)
    const waiting = dealt.hand.legal ? pushed : dealt
    assert.deepEqual(waiting.hand.waiting, { type: "play", high: 100, call: 0 })
    assert.equal(waiting.hand.legal, null)
    checkHand(await viewer.event("state", (s) => s.hand?.num === dealt.num), "")

    guest.close()
    const resumed = await connect("table", guestKey, code)
    const restored = await resumed.call("sync", { code })
    checkHand(restored, seat.me)
    const mine = (s) => s.hand.seats.find((t) => t.id === seat.me).cards
    assert.ok(mine(restored).every((c, i) => c === mine(pushed)[i]))
    await host.call("chat", { code, text: "Test message" })
    checkHand(await resumed.event("state", (s) => s.chat.length === 1), seat.me)
    // No client sends another command until the alarm pauses the hand.
    checkHand(await viewer.event("state", (s) => s.pause === "Turn expired"), "")

    const result = await host.call("close", { code })
    closed = result.left === true
    assert.ok(closed)
    for (const peer of [viewer, resumed])
      await peer.event("reset", (b) => b.code === code && !!b.error)
    assert.ok(
      (await post("lobby", { owner })).rooms.some((room) => room.code === code && room.closed),
    )
    assert.ok(!(await post("lobby")).code)
  } finally {
    if (!closed) await host.call("close", { code })
  }
}

async function blackjack() {
  const observer = await connect("blackjack"),
    player = await connect("blackjack")
  const empty = await observer.call("sync")
  assert.ok(!empty.dealer && !empty.seats.length, "Requires empty blackjack seats")
  const seat = await player.call("player", { name: "Player" })
  try {
    const push = await observer.event("state", (s) => s.rev === seat.rev)
    assert.ok(!push.me && push.seats.length === 1 && push.seats[0].id === seat.me)
    assert.ok(!("shoe" in push) && !("key" in push.seats[0]))
  } finally {
    await player.call("leave", { rev: seat.rev })
  }
  await observer.event("state", (s) => !s.seats.length)
}

async function isolation() {
  // Reuse the same seat key deliberately. Routing must isolate even identical credentials.
  const key = fresh()
  const create = (name) => post("create", { key, name, owner, config: defaultConfig })
  const [a, b] = await Promise.all([create("Alpha"), create("Bravo")])
  assert.notEqual(a.code, b.code)
  const hostA = await connect("table", key, a.code),
    hostB = await connect("table", key, b.code)
  await hostA.call("sync")
  await hostB.call("sync")
  await hostA.call("sync", { code: b.code }, 400)
  await hostA.call("lobby", { owner }, 400)
  await hostA.call("create", { owner }, 400)
  await post("sync", { code: b.code, key }, "table?room=" + a.code, 400)
  const guest = await connect("table", fresh(), a.code)
  const joined = await guest.call("join", { name: "Guest", position: 1 })
  await hostA.event("state", (s) => s.players.length === 2)
  const ready = await hostA.call("stacks", { stacks: { [joined.me]: 10000, [a.me]: 10000 } })
  await hostA.call("deal", { num: ready.num })
  await guest.call("chat", { text: "Room A only" })
  checkHand(await hostA.event("state", (s) => s.chat.length === 1), a.me)
  const stateB = await hostB.call("sync")
  assert.equal(stateB.code, b.code)
  assert.equal(stateB.players.length, 1)
  assert.ok(!stateB.hand && !stateB.chat.length)
  await hostA.call("close")
  await guest.event("reset")
  await hostB.call("sync")
  hostB.assertQuiet()
  await hostB.call("close")
  await post("create", {}, "blackjack", 403)
  const [left, right] = await Promise.all([
    post("create", { owner }, "blackjack"),
    post("create", { owner }, "blackjack"),
  ])
  assert.notEqual(left.code, right.code)
  const leftSeat = await connect("blackjack", key, left.code)
  const rightSeat = await connect("blackjack", key, right.code)
  const defaultSeat = await connect("blackjack")
  await rightSeat.call("sync")
  await defaultSeat.call("sync")
  await leftSeat.call("sync", { code: right.code }, 400)
  await post("sync", { code: right.code }, "table", 400)
  await post("sync", { code: a.code }, "blackjack", 400)
  const seat = await leftSeat.call("player", { name: "First" })
  await leftSeat.call("bet", { amount: 200, rev: seat.rev })
  for (const peer of [rightSeat, defaultSeat]) {
    const state = await peer.call("sync")
    assert.equal(state.seats.length, 0)
    assert.ok(!state.me)
    peer.assertQuiet()
  }
  assert.equal((await leftSeat.call("sync")).seats[0].bet, 200)
  console.log(
    "PASS simultaneous rooms, mismatched commands, private updates, resets and default blackjack isolation",
  )
}

async function tripleDrawGame(game, size, bomb = false) {
  const key = fresh(),
    other = fresh()
  const table = await post("create", {
    key,
    owner,
    name: "Host",
    config: { ...defaultConfig, game, bomb, double: bomb },
  })
  const host = await connect("table", key, table.code)
  const guest = await connect("table", other, table.code)
  const watcher = await connect("table", fresh(), table.code)
  await watcher.call("watch")
  const seat = await guest.call("join", { name: "Guest", position: 1 })
  await host.call("stacks", { stacks: { [seat.me]: 10000, [table.me]: 10000 } })
  let state = await host.call("deal", { num: 0 })
  assert.equal(state.hand.bomb, bomb)
  assert.equal(state.hand.phase, bomb ? "draw" : "play")
  assert.deepEqual(state.hand.boards, [])
  if (bomb) {
    assert.equal(state.hand.pot, 400)
    assert.ok(state.hand.seats.every((seat) => seat.paid === 200 && seat.bet === 0))
  }
  const peers = new Map([
    [table.me, host],
    [seat.me, guest],
  ])
  let draws = 0,
    moves = 0
  while (state.hand.phase !== "done") {
    const { actor, num, seq, phase } = state.hand
    const peer = peers.get(actor)
    const mine = await peer.call("sync")
    const own = mine.hand.seats.find((player) => player.id === actor)
    assert.equal(own.cards.length, size)
    assert.ok(own.cards.every((card) => card >= 0))
    const spectator = await watcher.event("state", (update) => update.hand?.seq === seq)
    assert.equal(spectator.hand.waiting, null)
    if (phase === "draw" && draws % 2 === 0) {
      const other = peer === host ? guest : host
      const waiting = await other.call("sync")
      assert.deepEqual(waiting.hand.waiting, { type: "draw" })
      assert.equal(waiting.hand.legal, null)
    }
    assert.ok(spectator.hand.seats.every((player) => !("discarded" in player)))
    assert.ok(!("discards" in spectator.hand) && !("deck" in spectator.hand))
    assert.ok(spectator.hand.seats.every((player) => player.cards.every((card) => card === -1)))
    if (phase === "draw") {
      assert.equal(mine.hand.legal, null)
      const choices = draws % 2 === 0 ? [0, size - 1] : []
      state = await peer.call("draw", { num, seq, choices })
      const changed = state.hand.seats.find((player) => player.id === actor)
      assert.ok(
        own.cards.every(
          (card, index) => (changed.cards[index] !== card) === choices.includes(index),
        ),
      )
      await peer.call("draw", { num, seq, choices }, 400)
      draws++
    } else {
      state = await peer.call("act", { num, seq, kind: mine.hand.legal.call ? "call" : "check" })
      moves++
    }
    assert.ok(draws <= 6 && moves <= 8)
  }
  assert.equal(draws, 6)
  assert.equal(moves, bomb ? 6 : 8)
  assert.equal(
    state.players.reduce((sum, player) => sum + player.stack, 0),
    20000,
  )
  assert.ok(
    state.hand.seats
      .filter((player) => player.prize)
      .every((player) => player.shown.every(Boolean)),
  )
  await host.call("close")
  console.log(
    "PASS pot-limit " +
      game +
      (bomb ? " bomb" : "") +
      " WebSocket draws, stand pat, privacy and payouts",
  )
}

try {
  await poker()
  await tripleDrawGame("Badugi", 4)
  await tripleDrawGame("2–7 Triple Draw", 5)
  await tripleDrawGame("Badugi", 4, true)
  await tripleDrawGame("2–7 Triple Draw", 5, true)
  await blackjack()
  await isolation()
  console.log(
    "PASS WebSocket lobby, seating, private deals, reconnect, turn alarm, table reset and blackjack",
  )
} finally {
  for (const ws of sockets) ws.close()
}
