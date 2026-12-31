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

async function connect(game = "table", key = fresh()) {
  const ws = new WebSocket(base + "/api/" + game)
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
    async call(type, fields = {}) {
      const seq = ++id
      ws.send(JSON.stringify({ id: seq, body: { type, key, ...fields } }))
      const reply = await receive((m) => m.id === seq, type + " reply")
      assert.ok(reply.status === 200, game + " " + type + " failed")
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
  const host = await connect(),
    lobby = await connect(),
    viewer = await connect()
  const guestKey = fresh(),
    guest = await connect("table", guestKey)
  const initial = await lobby.call("lobby")
  assert.ok(!initial.code && !initial.hostAllowed, "Requires an empty poker lobby")
  assert.ok((await host.call("lobby", { owner })).hostAllowed)
  lobby.ping()
  await lobby.event("pong")

  const table = await host.call("create", {
    owner,
    name: "Host",
    config: { ...defaultConfig, timer: 5 },
  })
  const { code } = table
  let closed = false
  try {
    await lobby.event("lobby", (b) => b.code === code)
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
    checkHand(await viewer.event("state", (s) => s.hand?.num === dealt.num), "")

    guest.close()
    const resumed = await connect("table", guestKey)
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
    await lobby.event("lobby", (b) => b.code === "")
    assert.ok(!(await lobby.call("lobby")).code)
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

try {
  await poker()
  await blackjack()
  console.log(
    "PASS WebSocket lobby, seating, private deals, reconnect, turn alarm, table reset and blackjack",
  )
} finally {
  for (const ws of sockets) ws.close()
}
