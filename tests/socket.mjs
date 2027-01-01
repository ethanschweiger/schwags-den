import assert from "node:assert/strict"
import { test } from "node:test"
import { GameError, gameSocket } from "../lib/socket.ts"

// Drive the client offline, including late frames from a retired connection.
function setup(t, game = "table", protocol = "https:") {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] })
  const peers = [],
    events = [],
    connections = []
  class FakeSocket {
    static OPEN = 1
    frames = []
    readyState = 0
    constructor(url) {
      this.url = url
      peers.push(this)
    }
    open() {
      this.readyState = 1
      return this.onopen()
    }
    close() {
      this.readyState = 3
      this.onclose()
    }
    send(text) {
      assert.equal(this.readyState, 1)
      this.frames.push(JSON.parse(text))
    }
    message(frame) {
      this.onmessage({ data: JSON.stringify(frame) })
    }
    reply(id, body, status = 200) {
      this.message({ id, body, status })
    }
  }
  const page = new EventTarget(),
    browser = new EventTarget()
  const location = {
    protocol,
    host: "example.test:5173",
    hash: "#host=private",
    search: "?room=sample",
  }
  const cleanup = []
  for (const [key, value] of Object.entries({
    document: page,
    window: browser,
    location,
    WebSocket: FakeSocket,
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    cleanup.push(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else delete globalThis[key]
    })
  }
  const role = { type: game === "table" ? "watch" : "sync", key: "test-seat" }
  const client = gameSocket(
    "/api/" + game,
    {
      async subscribe(request) {
        await request(role)
      },
      receive(event) {
        events.push(event)
      },
      status(connected) {
        connections.push(connected)
      },
    },
    game === "table" ? "ABC234" : undefined,
  )
  t.after(() => {
    client.close()
    for (const undo of cleanup) undo()
  })
  async function accept() {
    const peer = peers.at(-1)
    const connected = peer.open()
    assert.equal(client.ready, false)
    assert.deepEqual(
      peer.frames.map((f) => f.body),
      [role],
    )
    peer.reply(peer.frames[0].id, { rev: 1 })
    await connected
    assert.equal(client.ready, true)
    return peer
  }
  return {
    peers,
    client,
    accept,
    events,
    connections,
    role,
    window: browser,
    page,
    tick: (ms) => t.mock.timers.tick(ms),
  }
}

test("the upgrade URL contains only the game endpoint and explicit room code", async (t) => {
  const { accept } = setup(t)
  const peer = await accept()
  assert.equal(peer.url, "wss://example.test:5173/api/table?room=ABC234")
  assert.equal(peer.frames[0].id, 1)
})

test("local blackjack uses ws and separates pushed states from out-of-order replies", async (t) => {
  const { accept, client, events } = setup(t, "blackjack", "http:")
  const peer = await accept()
  assert.equal(peer.url, "ws://example.test:5173/api/blackjack")
  const seat = client.request({ type: "player" }),
    move = client.request({ type: "bet" })
  const [, a, b] = peer.frames
  assert.ok(b.id > a.id && a.id > 0)
  const state = { event: "state", body: { rev: 3, me: "sample" } }
  peer.message(state)
  peer.reply(b.id, { error: "Table changed." }, 409)
  peer.reply(a.id, { rev: 2 })
  await assert.rejects(move, GameError)
  assert.deepEqual(await seat, { rev: 2 })
  assert.deepEqual(events, [state])
  assert.equal(client.ready, true)
})

test("interrupted moves reject once, reconnect with the current role and never replay bets", async (t) => {
  const { accept, client, role, peers, tick, connections, events } = setup(t)
  const first = await accept()
  role.type = "sync"
  const pending = client.request({ type: "act", kind: "raise" })
  first.close()
  await assert.rejects(pending, /interrupted/)
  await assert.rejects(client.request({ type: "act", kind: "call" }), /interrupted/)
  tick(499)
  assert.equal(peers.length, 1)
  tick(1)
  const second = await accept()
  assert.deepEqual(
    second.frames.map((f) => f.body.type),
    ["sync"],
  )
  first.message({ event: "state", body: { rev: 10 } })
  first.close()
  assert.deepEqual(events, [])
  assert.deepEqual(connections, [true, false, true])
  assert.equal(client.ready, true)
})

test("lobby, spectator updates and resets arrive without periodic state requests", async (t) => {
  const { accept, client, events, role, tick } = setup(t)
  const initial = await accept()
  const open = { event: "lobby", body: { code: "SAMPLE" } }
  initial.message(open)
  role.type = "watch"
  client.reconnect()
  const watching = await accept()
  const push = { event: "state", body: { code: "SAMPLE", spectator: true } }
  const reset = { event: "reset", body: { code: "SAMPLE", error: "Table closed." } }
  watching.message(push)
  tick(25000)
  assert.deepEqual(watching.frames[1], { event: "ping" })
  watching.message({ event: "pong" })
  tick(24999)
  assert.equal(watching.frames.length, 2)
  watching.message(reset)
  assert.deepEqual(events, [open, push, reset])
  assert.equal(client.ready, true)
})

test("retry delays grow to a limit and reset after a successful subscription", async (t) => {
  const { accept, peers, tick } = setup(t)
  for (const delay of [500, 1000, 2000, 4000, 8000, 15000, 15000]) {
    const count = peers.length
    peers.at(-1).close()
    tick(delay - 1)
    assert.equal(peers.length, count)
    tick(1)
    assert.equal(peers.length, count + 1)
  }
  const count = peers.length
  const peer = await accept()
  peer.close()
  tick(500)
  assert.equal(peers.length, count + 1)
})

test("missing pongs and timed-out moves reconnect without replay", async (t) => {
  const { accept, client, tick } = setup(t)
  await accept()
  tick(25000)
  tick(10000)
  assert.equal(client.ready, false)
  tick(500)
  await accept()
  const pending = client.request({ type: "join" })
  tick(12000)
  await assert.rejects(pending, /interrupted/)
  tick(500)
  await accept()
})

test("network changes and page restore subscribe afresh, cleanup cancels all timers", async (t) => {
  const { accept, client, peers, tick, window, page } = setup(t)
  await accept()
  window.dispatchEvent(new Event("offline"))
  tick(60000)
  assert.equal(peers.length, 1)
  window.dispatchEvent(new Event("online"))
  await accept()
  window.dispatchEvent(new Event("pagehide"))
  tick(60000)
  assert.equal(peers.length, 2)
  window.dispatchEvent(new Event("pageshow"))
  await accept()
  const interrupted = client.request({ type: "deal" })
  client.close()
  await assert.rejects(interrupted, /interrupted/)
  window.dispatchEvent(new Event("online"))
  page.dispatchEvent(new Event("visibilitychange"))
  tick(120000)
  assert.equal(peers.length, 3)
  assert.equal(client.ready, false)
})

test("a stale connection after system sleep is replaced on foregrounding", async (t) => {
  const { accept, peers, page } = setup(t)
  await accept()
  t.mock.timers.setTime(Date.now() + 60000)
  page.hidden = true
  page.dispatchEvent(new Event("visibilitychange"))
  assert.equal(peers.length, 1)
  page.hidden = false
  page.dispatchEvent(new Event("visibilitychange"))
  await accept()
  assert.equal(peers.length, 2)
})

test("a token or second query parameter cannot be used as a room code", () => {
  for (const code of ["1".repeat(64), "ABC234&key=private", "ABC234#host", "BLACKJACK", undefined])
    assert.throws(() => gameSocket("/api/table", {}, code), /Invalid room/)
})
