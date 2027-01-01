import assert from "node:assert/strict"
import { createHash, randomBytes } from "node:crypto"
import { readFileSync } from "node:fs"
import { registerHooks } from "node:module"
import { DatabaseSync } from "node:sqlite"
import { test } from "node:test"
import { defaultConfig } from "../lib/shared.ts"

// Run the real Workers handlers against a private, in-memory SQLite database.
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === "cloudflare:workers")
      return { shortCircuit: true, url: "data:text/javascript,export const env={}" }
    return next(id.startsWith(".") && !id.endsWith(".ts") ? id + ".ts" : id, context)
  },
})
const { env } = await import("cloudflare:workers")
const { POST: poker } = await import("../app/api/table/route.ts")
const { POST: blackjack } = await import("../app/api/blackjack/route.ts")
const { CardRoom } = await import("../worker/room.ts")
hooks.deregister()

const key = "1".repeat(64),
  guest = "2".repeat(64),
  owner = randomBytes(32).toString("hex")
env.SECONDARY_HOST_SHA256 = createHash("sha256").update(owner).digest("hex")
const idle = 30 * 60 * 1000,
  start = 1800000000000
function setup(t) {
  let time = start
  t.mock.method(Date, "now", () => time)
  const sqlite = new DatabaseSync(":memory:")
  t.after(() => sqlite.close())
  sqlite.exec(readFileSync(new URL("../migrations/0001_rooms.sql", import.meta.url), "utf8"))
  sqlite.exec(readFileSync(new URL("../migrations/0002_lobby.sql", import.meta.url), "utf8"))
  sqlite.exec(
    readFileSync(new URL("../migrations/0003_room_directory.sql", import.meta.url), "utf8"),
  )
  env.DB = {
    prepare(sql) {
      const stmt = sqlite.prepare(sql)
      let args = []
      return {
        bind(...values) {
          args = values
          return this
        },
        all() {
          return { results: stmt.all(...args) }
        },
        first() {
          return stmt.get(...args) ?? null
        },
        run() {
          return { meta: stmt.run(...args) }
        },
      }
    },
  }
  async function post(handler, type, body = {}) {
    const response = await handler(
      new Request("https://test.invalid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, type, ...body }),
      }),
    )
    const data = await response.json()
    assert.ok(response.status < 500, JSON.stringify(data.error))
    return { ...data, status: response.status }
  }
  const play = (type, body) => post(poker, type, body)
  const bj = (type, body) => post(blackjack, type, body)
  const create = async () => {
    const result = await play("create", { name: "Host", owner, config: defaultConfig })
    assert.ok(result.code, result.error)
    return result.code
  }
  return {
    play,
    bj,
    create,
    advance: (ms) => {
      time += ms
    },
    row: (code) => sqlite.prepare("SELECT * FROM rooms WHERE code=?").get(code),
  }
}

test("Poker host heartbeats, restores, lobby and watching do not keep a table alive", async (t) => {
  const { play, create, row, advance } = setup(t)
  const code = await create()
  advance(idle - 1)
  const pulse = await play("sync", { code })
  assert.equal(pulse.code, code)
  assert.equal(pulse.idleUntil, start + idle)
  assert.equal((await play("restore", { owner, code, key: guest })).code, code)
  assert.equal((await play("watch", { code })).spectator, true)
  assert.ok(
    (await play("lobby", { owner })).rooms.some((entry) => entry.code === code && !entry.closed),
  )
  assert.equal(row(code).touched, start)
  advance(1)
  assert.ok(!(await play("lobby", { owner })).rooms.some((entry) => entry.code === code))
  assert.equal((await play("watch", { code })).status, 410)
  assert.equal(row(code), undefined)
})

test("An actual move extends poker's deadline, and closed history is preserved", async (t) => {
  const { play, create, row, advance } = setup(t)
  const old = await create()
  assert.ok((await play("close", { code: old })).left)
  const history = row(old)
  const code = await create()
  advance(idle - 1000)
  assert.equal(
    (await play("join", { key: guest, code, position: 1, name: "Guest" })).players.length,
    2,
  )
  advance(1001)
  assert.ok(
    (await play("lobby", { owner })).rooms.some((entry) => entry.code === code && !entry.closed),
  )
  advance(idle - 1001)
  const fresh = await create()
  assert.ok(
    (await play("lobby", { owner })).rooms.some((entry) => entry.code === fresh && !entry.closed),
  )
  assert.equal((await play("watch", { code })).status, 410)
  assert.equal(row(code), undefined)
  assert.deepEqual(row(old), history)
})

for (const type of ["watch", "join", "sync", "restore", "seats", "keep"]) {
  test("A stale " + type + " request cannot reopen an idle poker room", async (t) => {
    const { play, create, row, advance } = setup(t)
    const code = await create()
    advance(idle)
    const result = await play(type, {
      code,
      owner,
      key: type === "join" ? guest : key,
      name: "Guest",
      position: 1,
    })
    assert.equal(result.status, 410)
    assert.match(result.error, /idle/i)
    assert.equal(row(code), undefined)
    assert.equal((await play("sync", { code })).status, 404)
  })
}

test("Blackjack heartbeats do not extend idle time, actions do, and poker stays independent", async (t) => {
  const { bj, create, play, advance, row } = setup(t)
  const code = await create()
  const player = await bj("player", { name: "Jo" })
  advance(60000)
  const bet = await bj("bet", { amount: 100, rev: player.rev })
  assert.equal(bet.seats[0].bet, 100)
  advance(idle - 60000)
  assert.ok(!(await play("lobby", { owner })).rooms.some((entry) => entry.code === code))
  assert.equal((await play("watch", { code })).status, 410)
  assert.equal(row(code), undefined)
  assert.equal((await bj("sync")).seats.length, 1)
  const fresh = await create()
  advance(59999)
  assert.equal((await bj("sync")).seats.length, 1)
  assert.equal(row("BLACKJACK").touched, start + 60000)
  advance(1)
  const empty = await bj("sync")
  assert.equal(empty.cleared, true)
  assert.equal(empty.dealer, null)
  assert.deepEqual(empty.seats, [])
  assert.equal(empty.round, 0)
  assert.ok(empty.rev > bet.rev)
  assert.equal((await bj("sync")).rev, empty.rev)
  assert.ok(
    (await play("lobby", { owner })).rooms.some((entry) => entry.code === fresh && !entry.closed),
  )
})

test("Only a seated player can explicitly keep a table open", async (t) => {
  const { bj, play, create, row, advance } = setup(t)
  const code = await create()
  const { rev } = await bj("player", { name: "Jo" })
  advance(idle - 1000)
  assert.ok((await play("keep", { code, key: guest })).error)
  assert.ok((await bj("keep", { rev, key: guest })).error)
  assert.equal(row(code).touched, start)
  assert.equal(row("BLACKJACK").touched, start)
  assert.equal((await play("keep", { code })).idleUntil, Date.now() + idle)
  assert.equal((await bj("keep", { rev })).idleUntil, Date.now() + idle)
  advance(1000)
  assert.ok(
    (await play("lobby", { owner })).rooms.some((entry) => entry.code === code && !entry.closed),
  )
  assert.equal((await bj("sync")).seats.length, 1)
})

test("Repeated joins and rejected actions do not reset the idle clock", async (t) => {
  const { play, create, row, advance } = setup(t)
  const code = await create()
  advance(idle - 1)
  assert.equal((await play("join", { code })).idleUntil, start + idle)
  assert.ok((await play("deal", { code, num: 0 })).error)
  assert.equal(row(code).touched, start)
  advance(1)
  assert.ok(!(await play("lobby", { owner })).rooms.some((entry) => entry.code === code))
  assert.equal((await play("watch", { code })).status, 410)
})

test("Hosting requires a configured verifier and the matching private key", async (t) => {
  const { play } = setup(t)
  const secondary = env.SECONDARY_HOST_SHA256
  t.after(() => {
    delete env.HOST_SHA256
    env.SECONDARY_HOST_SHA256 = secondary
  })
  delete env.SECONDARY_HOST_SHA256
  assert.equal((await play("lobby", { owner })).hostAllowed, false)
  assert.equal((await play("create", { owner, name: "Host", config: defaultConfig })).status, 400)
  env.HOST_SHA256 = secondary
  assert.equal((await play("lobby")).hostAllowed, false)
  assert.equal((await play("lobby", { owner: guest })).hostAllowed, false)
  assert.equal((await play("lobby", { owner })).hostAllowed, true)
  assert.ok((await play("create", { owner, name: "Host", config: defaultConfig })).code)
})

// Mirrors the small part of Cloudflare's socket and alarm APIs used by CardRoom.
// Rebuilding the object drops all in-memory state, just like hibernation.
function service(t, game = "SAMPLE", getByName) {
  globalThis.WebSocketRequestResponsePair = class {}
  t.after(() => {
    delete globalThis.WebSocketRequestResponsePair
  })
  const sockets = []
  let alarm = null
  const storage = new Map()
  const ctx = {
    id: { equals: (name) => name === game },
    getTags: () => [game === "blackjack" ? "BLACKJACK" : game],
    getWebSockets: () => sockets,
    storage: {
      get: (key) => storage.get(key),
      put: (key, value) => storage.set(key, value),
      getAlarm: () => alarm,
      setAlarm: (ms) => {
        alarm = ms
      },
      deleteAlarm: () => {
        alarm = null
      },
    },
    setWebSocketAutoResponse() {},
  }
  const wake = () =>
    new CardRoom(ctx, { DB: env.DB, CARD_ROOMS: { idFromName: (name) => name, getByName } })
  let room = wake()
  const peer = (token = key) => {
    let id = 0,
      attachment
    const messages = []
    const socket = {
      readyState: 1,
      deserializeAttachment: () => attachment,
      serializeAttachment: (data) => {
        attachment = data
      },
      send: (text) => messages.push(JSON.parse(text)),
      close: () => {
        socket.readyState = 3
      },
    }
    sockets.push(socket)
    return {
      messages,
      command: async (type, fields = {}) => {
        await room.webSocketMessage(
          socket,
          JSON.stringify({ id: ++id, body: { type, key: token, ...fields } }),
        )
        const reply = messages.pop()
        assert.equal(reply.id, id)
        assert.equal(reply.status, 200)
        return reply.body
      },
      attached: () => attachment,
    }
  }
  return {
    peer,
    async create(fields = {}) {
      const res = await room.fetch(
        new Request("https://test.invalid/api/table?room=" + game, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key,
            type: "create",
            code: game,
            owner,
            name: "Host",
            config: defaultConfig,
            ...fields,
          }),
        }),
      )
      assert.equal(res.status, 200)
      const result = await res.json()
      assert.equal(result.code, game)
      return result
    },
    fetch: (url) => room.fetch(new Request(url)),
    scheduled: () => alarm,
    fire: async () => {
      alarm = null
      room = wake()
      await room.alarm()
    },
  }
}

test("a sleeping poker room pushes turn expiry and wipes the table without a browser poll", async (t) => {
  const { row, advance } = setup(t)
  const server = service(t)
  const host = server.peer(),
    friend = server.peer(guest),
    watcher = server.peer("3".repeat(64))
  const { code, me } = await server.create({
    owner,
    name: "Host",
    config: { ...defaultConfig, timer: 5 },
  })
  await host.command("sync", { code })
  assert.ok(!JSON.stringify(host.attached()).includes(owner))
  await watcher.command("watch", { code })
  const entered = await friend.command("join", { code, name: "Guest", position: 3 })
  await host.command("stacks", { code, stacks: { [me]: 5000, [entered.me]: 5000 } })
  await host.command("deal", { code, num: 0 })
  assert.equal(server.scheduled(), start + 5000)
  advance(5001)
  await server.fire()
  for (const peer of [host, friend, watcher]) {
    assert.equal(peer.messages.at(-1).body.pause, "Turn expired")
  }
  assert.ok(watcher.messages.at(-1).body.hand.seats.every((p) => p.cards.every((c) => c === -1)))
  assert.equal(server.scheduled(), start + idle)
  assert.equal(row(code).touched, start)
  advance(idle - 5001)
  await server.fire()
  assert.equal(row(code), undefined)
  assert.equal(server.scheduled(), null)
  assert.equal(friend.messages.at(-1).event, "reset")
  assert.equal(watcher.attached().role, "lobby")
})

test("a host restore revokes the old socket before broadcasting private state", async (t) => {
  setup(t)
  const server = service(t)
  const old = server.peer(),
    replacement = server.peer(guest)
  const { code } = await server.create()
  await old.command("sync", { code })
  await replacement.command("restore", { owner, code })
  assert.equal(old.messages.at(-1).event, "reset")
  assert.deepEqual(old.attached(), { role: "lobby" })
  await replacement.command("chat", { code, text: "seated only" })
  assert.ok(!JSON.stringify(old.messages).includes("seated only"))
})

test("blackjack alarms publish disconnects and clear idle bets without a client refresh", async (t) => {
  const { advance, row } = setup(t)
  const server = service(t, "blackjack"),
    player = server.peer(),
    observer = server.peer(guest)
  await observer.command("sync")
  const seat = await player.command("player", { name: "Player" })
  await player.command("bet", { amount: 100, rev: seat.rev })
  assert.equal(server.scheduled(), start + 35001)
  advance(35001)
  await server.fire()
  assert.equal(observer.messages.at(-1).body.seats[0].away, true)
  assert.equal(row("BLACKJACK").touched, start)
  advance(idle - 35001)
  await server.fire()
  assert.equal(observer.messages.at(-1).body.cleared, true)
  assert.deepEqual(player.messages.at(-1).body.seats, [])
  assert.equal(server.scheduled(), null)
})

test("room alarms survive hibernation and expire only their own poker and blackjack rows", async (t) => {
  const { row, advance } = setup(t)
  const first = service(t, "ALPHA2"),
    second = service(t, "BRAV23"),
    named = service(t, "BTEST23")
  const a = await first.create()
  await named.create()
  assert.equal(named.scheduled(), start + idle)
  const viewer = first.peer(guest),
    observer = named.peer()
  await viewer.command("watch")
  await observer.command("sync")
  advance(5000)
  const b = await second.create()
  const host = second.peer()
  await host.command("sync")
  const saved = row(b.code)
  advance(idle - 5000)
  await first.fire()
  assert.equal(row(a.code), undefined)
  assert.equal(viewer.messages.at(-1).event, "reset")
  assert.deepEqual(observer.messages, [])
  await named.fire()
  assert.equal(row("BTEST23"), undefined)
  assert.equal(observer.messages.at(-1).event, "reset")
  assert.deepEqual(row(b.code), saved)
  assert.deepEqual(host.messages, [])
  assert.equal(second.scheduled(), start + idle + 5000)
  advance(5000)
  await second.fire()
  assert.equal(row(b.code), undefined)
  assert.equal(host.messages.at(-1).event, "reset")
})

test("directory, host recovery and explicit reopen are scoped to the chosen code", async (t) => {
  const { play, create, row } = setup(t)
  const code = await create(),
    other = await create()
  const untouched = row(other)
  assert.notEqual(code, other)
  assert.deepEqual((await play("lobby", { owner: guest })).rooms, [])
  const list = await play("lobby", { owner })
  assert.deepEqual(list.rooms.map((entry) => entry.code).sort(), [code, other].sort())
  assert.deepEqual(Object.keys(list.rooms[0]).sort(), ["closed", "code", "touched"])
  assert.ok((await play("restore", { code, owner: guest, key: guest })).error)
  assert.ok((await play("close", { code })).left)
  assert.ok((await play("reopen", { code, key: guest })).error)
  assert.ok((await play("restore", { code, owner })).error)
  assert.ok((await play("lobby", { owner })).rooms.find((entry) => entry.code === code).closed)
  const reopened = await play("reopen", { code, owner, key: guest })
  assert.equal(reopened.me, reopened.host)
  assert.equal(reopened.code, code)
  assert.ok((await play("sync", { code, key })).error)
  assert.deepEqual(row(other), untouched)
})

test("a pre-upgrade poker alarm hands the original deadline to the code's object", async (t) => {
  const { create, row, advance } = setup(t)
  const code = await create()
  env.DB.prepare("UPDATE rooms SET state=json_set(state,'$.single',1) WHERE code=?")
    .bind(code)
    .run()
  const original = row(code)
  const other = await create()
  const destination = service(t, code)
  const calls = []
  const legacy = service(t, "poker", (name) => {
    calls.push(name)
    return destination
  })
  advance(5000)
  await legacy.fire()
  assert.deepEqual(calls, [code])
  assert.deepEqual(row(code), original)
  assert.equal(destination.scheduled(), start + idle)
  assert.equal(legacy.scheduled(), null)
  advance(idle - 5000)
  await destination.fire()
  assert.equal(row(code), undefined)
  assert.ok(row(other))
})
