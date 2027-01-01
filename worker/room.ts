import { POST as poker, removeExpired } from "../app/api/table/route.ts"
import { POST as blackjack } from "../app/api/blackjack/route.ts"
import { view, watch, tick, type Room, type Command } from "../lib/engine.ts"
import { bjChange, bjView, newTable, type BJ } from "../lib/blackjack.ts"
import { deadline, expired } from "../lib/idle.ts"
import { blackjackCode, DEFAULT_BLACKJACK, pokerCode } from "../lib/rooms.ts"
import type { Update } from "./events.ts"

type Subscription =
  | { role: "lobby" }
  | { role: "viewer"; code: string }
  | { role: "player"; code: string; key: string }
  | { role: "blackjack"; key: string }
type Row = { code: string; revision: number; state: string; touched: number }
type Frame = { id: number; body: Command }
type ResponseBody = { code?: string; left?: boolean; error?: string }

// One object per room. D1 remains authoritative across restarts. Socket
// attachments contain only the subscription and never the poker host token.
export class CardRoom implements DurableObject {
  private readonly ctx: DurableObjectState
  private readonly db: D1Database
  private readonly rooms: Cloudflare.Env["CARD_ROOMS"]
  private savedCode?: string
  private tail: Promise<void> = Promise.resolve()

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    this.ctx = ctx
    this.db = env.DB
    this.rooms = env.CARD_ROOMS
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair('{"event":"ping"}', '{"event":"pong"}'),
    )
  }

  // D1 calls yield to the event loop. Serialize moves and alarms so broadcasts
  // cannot pass a previous move in flight. A failed request cannot jam the queue.
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task)
    this.tail = result.then(
      () => {},
      () => {},
    )
    return result
  }

  private owns(code: string) {
    const name = code === DEFAULT_BLACKJACK ? "blackjack" : code
    return (
      (code === DEFAULT_BLACKJACK || pokerCode(code) || blackjackCode(code)) &&
      this.ctx.id.equals(this.rooms.idFromName(name))
    )
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const code = url.searchParams.get("room") ?? DEFAULT_BLACKJACK
    if (!this.owns(code)) return new Response(null, { status: 400 })
    if (url.pathname === "/recover-alarm") {
      await this.enqueue(() => this.advance(code))
      return new Response(null, { status: 204 })
    }
    if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      const [client, server] = Object.values(new WebSocketPair())
      // Tags survive hibernation and cannot be replaced by a client message.
      this.ctx.acceptWebSocket(server, [code])
      return new Response(null, { status: 101, webSocket: client })
    }
    return this.enqueue(() => this.run(request, code))
  }

  private async run(req: Request, code: string, sender?: WebSocket) {
    const updates: Update[] = []
    const handler = pokerCode(code) ? poker : blackjack
    const response = await handler(req, (update) => updates.push(update), code)
    for (const update of updates) this.broadcast(update, response.ok ? sender : undefined)
    if (updates.length) await this.schedule(updates[updates.length - 1], code)
    return response
  }

  async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== "string" || message.length > 16384) {
      socket.close(1009, "Invalid frame size")
      return
    }
    let frame: Frame
    try {
      frame = JSON.parse(message)
      if (
        !Number.isSafeInteger(frame.id) ||
        frame.id < 1 ||
        !frame.body ||
        typeof frame.body.type !== "string"
      )
        throw Error()
    } catch {
      socket.close(1008, "Invalid message")
      return
    }
    const { id, body: command } = frame
    const [code] = this.ctx.getTags(socket)
    if (!code || !this.owns(code)) {
      socket.close(1008, "Reload to select a room.")
      return
    }
    if (
      command.type === "create" ||
      command.type === "lobby" ||
      (command.code !== undefined && command.code !== code)
    ) {
      this.send(socket, { id, status: 400, body: { error: "Command does not match this room." } })
      return
    }
    command.code = code
    await this.enqueue(async () => {
      try {
        const req = new Request("https://game.invalid/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(command),
        })
        const response = await this.run(req, code, socket)
        const body = await response.json<ResponseBody>()
        if (response.ok) {
          const sub = this.subscription(command, body)
          if (sub) socket.serializeAttachment(sub)
        }
        this.send(socket, { id, status: response.status, body })
      } catch {
        this.send(socket, {
          id,
          status: 500,
          body: { error: "Unable to confirm move. Reconnect to check the table." },
        })
      }
    })
  }

  private subscription(cmd: Command, result: ResponseBody): Subscription | null {
    if (!pokerCode(cmd.code)) return { role: "blackjack", key: cmd.key }
    if (result.left) return { role: "lobby" }
    if (cmd.type === "seats") return null
    const code = result.code ?? cmd.code
    return cmd.type === "watch" ? { role: "viewer", code } : { role: "player", code, key: cmd.key }
  }

  private send(socket: WebSocket, payload: unknown) {
    try {
      socket.send(JSON.stringify(payload))
    } catch {
      this.webSocketError(socket)
    }
  }

  private broadcast(update: Update, sender?: WebSocket) {
    for (const other of this.ctx.getWebSockets()) {
      if (other === sender || other.readyState !== 1) continue
      try {
        const sub = other.deserializeAttachment() as Subscription | null
        if (!sub || sub.role === "lobby") continue
        if (update.game === "expired" && sub.role === "blackjack") {
          other.serializeAttachment({ role: "lobby" })
          this.send(other, {
            event: "reset",
            body: { code: update.code, error: "This blackjack table expired." },
          })
          continue
        }
        if (update.game === "blackjack") {
          if (sub.role !== "blackjack") continue
          const table = update.table
          this.send(other, {
            event: "state",
            body: {
              ...bjView(table, sub.key, table.version ?? 0),
              now: Date.now(),
              ...(update.cleared ? { cleared: true } : { idleUntil: deadline(update.touched) }),
            },
          })
          continue
        }
        const code = update.game === "expired" ? update.code : update.room.code
        const closed = update.game === "expired" || update.room.closed
        if (sub.role === "blackjack" || sub.code !== code) continue
        if (
          update.game === "poker" &&
          !closed &&
          (sub.role === "viewer" ||
            update.room.players.some((player) => player.key === sub.key && !player.gone))
        ) {
          // Never share the actor's reply. Rebuild hidden cards, controls and history per seat.
          const state =
            sub.role === "viewer"
              ? watch(update.room, update.rev)
              : view(update.room, sub.key, update.rev)
          this.send(other, {
            event: "state",
            body: { ...state, idleUntil: deadline(update.touched) },
          })
        } else {
          const error =
            update.game === "expired"
              ? "This table has closed due to inactivity."
              : closed
                ? "This table has closed."
                : "You’re no longer seated at this table."
          other.serializeAttachment({ role: "lobby" })
          this.send(other, { event: "reset", body: { code, error } })
        }
      } catch {
        // A disconnected peer must never turn a committed action into an error.
        this.webSocketError(other)
      }
    }
  }

  private async schedule(update: Update, code: string) {
    // The object ID is opaque when an alarm wakes us without any live sockets.
    if (this.savedCode !== code) {
      await this.ctx.storage.put("code", code)
      this.savedCode = code
    }
    const next = nextDeadline(update, Date.now(), blackjackCode(code))
    if (next === null) await this.ctx.storage.deleteAlarm()
    else if (next !== (await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(next)
  }

  // Timers keep running with no connected clients and never count as user activity.
  async alarm() {
    await this.enqueue(async () => {
      if (this.ctx.id.equals(this.rooms.idFromName("poker"))) {
        // An alarm scheduled by the old singleton can outlive a deployment.
        // Hand off its saved table once, without advancing it from two queues.
        const legacy = await this.db
          .prepare(
            "SELECT code FROM rooms WHERE json_extract(state,'$.single')=1 AND json_extract(state,'$.closed')=0",
          )
          .all<{ code: string }>()
        for (const { code } of legacy.results) {
          if (!pokerCode(code)) continue
          const response = await this.rooms
            .getByName(code)
            .fetch("https://game.invalid/recover-alarm?room=" + code)
          if (!response.ok) throw Error("Room handoff failed")
        }
        return
      }
      const code =
        this.savedCode ?? (await this.ctx.storage.get<string>("code")) ?? DEFAULT_BLACKJACK
      if (this.owns(code)) await this.advance(code)
    })
  }

  private async advance(code: string) {
    const row = await this.db
      .prepare("SELECT code,revision,state,touched FROM rooms WHERE code=?")
      .bind(code)
      .first<Row>()
    if (!row) return
    let update: Update
    let changed: boolean
    if (!pokerCode(code)) {
      if (blackjackCode(code) && expired(row.touched)) {
        const removed = await this.db
          .prepare("DELETE FROM rooms WHERE code=? AND revision=?")
          .bind(code, row.revision)
          .run()
        if (!removed.meta.changes) throw Error("Concurrent expiry")
        this.broadcast({ game: "expired", code })
        return
      }
      const table = JSON.parse(row.state) as BJ
      const cleared = expired(row.touched)
      const next = cleared ? { ...newTable(), version: (table.version ?? 0) + 1 } : table
      // An empty key can never own a seat. Only expire disconnected players.
      changed = cleared || bjChange(next, { type: "sync", key: "" })
      update = {
        game: "blackjack",
        table: next,
        cleared,
        touched: cleared ? Date.now() : row.touched,
      }
    } else {
      const room = JSON.parse(row.state) as Room
      if (room.closed) return
      if (expired(row.touched)) {
        if (!(await removeExpired(this.db, row, (value) => this.broadcast(value))))
          throw Error("Concurrent expiry")
        return
      }
      changed = tick(room, "")
      update = {
        game: "poker",
        room,
        rev: row.revision + (changed ? 1 : 0),
        touched: row.touched,
      }
    }
    if (changed) {
      const state = update.game === "poker" ? update.room : update.table
      const hit = await this.db
        .prepare(
          "UPDATE rooms SET state=?,revision=revision+1,touched=? WHERE code=? AND revision=?",
        )
        .bind(JSON.stringify(state), update.touched, row.code, row.revision)
        .run()
      if (!hit.meta.changes) throw Error("Concurrent table update")
    }
    if (changed || !pokerCode(code)) this.broadcast(update)
    await this.schedule(update, code)
  }

  webSocketClose(socket: WebSocket, code: number) {
    if (code !== 1006) socket.close(1000, "Disconnected")
  }

  webSocketError(socket: WebSocket) {
    try {
      socket.close(1011, "Socket error")
    } catch {
      /* already gone */
    }
  }
}

export function nextDeadline(
  update: Update,
  now = Date.now(),
  namedBlackjack = false,
): number | null {
  if (update.game === "expired") return null
  let next = deadline(update.touched)
  if (update.game === "poker") {
    const room = update.room
    if (room.closed) return null
    if (room.hand && !room.pause) {
      next = Math.min(
        next,
        room.hostSeen + 16001,
        room.auto || Infinity,
        room.hand.until || Infinity,
      )
    }
  } else {
    const table = update.table
    if (update.cleared || (!namedBlackjack && !table.round && !table.dealer && !table.seats.length))
      return null
    if (table.dealer) next = Math.min(next, table.dealer.seen + 90001)
    for (const player of [table.dealer, ...table.seats]) {
      if (!player) continue
      if (player.seen + 35001 > now) next = Math.min(next, player.seen + 35001)
      if (player !== table.dealer && (table.phase === "bets" || table.phase === "result"))
        next = Math.min(next, player.seen + 180000)
    }
  }
  return next
}
