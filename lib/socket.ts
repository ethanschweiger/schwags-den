import { pokerCode, blackjackCode } from "./rooms.ts"
export type TableEvent<State> =
  | { event: "state"; body: State }
  | { event: "reset"; body: { code: string; error: string } }
  | { event: "lobby"; body: { code: string } }

export type RequestGame = <T>(body: object) => Promise<T>
type Handlers<State> = {
  subscribe: (request: RequestGame) => Promise<void>
  receive: (message: TableEvent<State>) => void
  status: (ready: boolean) => void
}
type Timer = ReturnType<typeof setTimeout>
type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: Timer }

export class GameError extends Error {}
const unavailable = () => new Error("Connection interrupted. Check the table before trying again.")

// Connection recovery only asks for the current view. A bet may already have
// reached the dealer when the connection drops, so commands are never queued.
export function gameSocket<State>(
  path: "/api/table" | "/api/blackjack",
  handlers: Handlers<State>,
  code?: string,
) {
  if (path === "/api/table" ? !pokerCode(code) : code !== undefined && !blackjackCode(code))
    throw new Error("Invalid room code.")
  const url =
    (location.protocol === "https:" ? "wss://" : "ws://") +
    location.host +
    path +
    (code ? "?room=" + code : "")
  const pending = new Map<number, Pending>()
  let socket: WebSocket | undefined
  let retry: Timer | undefined,
    opening: Timer | undefined,
    ping: Timer | undefined,
    pong: Timer | undefined
  let nextId = 0,
    failures = 0,
    lastSeen = 0
  let stopped = false,
    suspended = false,
    offline = false,
    ready = false

  function disconnect() {
    const previous = socket
    socket = undefined
    ready = false
    clearTimeout(retry)
    clearTimeout(opening)
    clearTimeout(ping)
    clearTimeout(pong)
    for (const item of pending.values()) {
      clearTimeout(item.timer)
      item.reject(unavailable())
    }
    pending.clear()
    previous?.close()
    if (!stopped) handlers.status(false)
  }

  function lost() {
    disconnect()
    if (stopped || offline || suspended) return
    retry = setTimeout(connect, Math.min(15000, 500 * 2 ** Math.min(failures++, 5)))
  }

  function send<T>(ws: WebSocket, body: object): Promise<T> {
    if (ws !== socket || ws.readyState !== WebSocket.OPEN) return Promise.reject(unavailable())
    return new Promise<T>((resolve, reject) => {
      const id = ++nextId
      const timer = setTimeout(() => {
        if (socket === ws) lost()
      }, 12000)
      pending.set(id, { resolve: (value) => resolve(value as T), reject, timer })
      try {
        ws.send(JSON.stringify({ id, body }))
      } catch {
        lost()
      }
    })
  }

  // An application ping also works for sleeping server instances. It carries
  // no key, does not count as player activity, and never changes game state.
  function heartbeat(ws: WebSocket) {
    clearTimeout(ping)
    clearTimeout(pong)
    ping = setTimeout(() => {
      if (socket !== ws) return
      pong = setTimeout(() => {
        if (socket === ws) lost()
      }, 10000)
      try {
        ws.send(JSON.stringify({ event: "ping" }))
      } catch {
        lost()
      }
    }, 25000)
  }

  function connect() {
    if (stopped || offline || suspended || socket) return
    clearTimeout(retry)
    let ws: WebSocket
    try {
      ws = new WebSocket(url)
    } catch {
      lost()
      return
    }
    socket = ws
    opening = setTimeout(() => {
      if (socket === ws) lost()
    }, 12000)
    ws.onerror = ws.onclose = () => {
      if (socket === ws) lost()
    }
    ws.onopen = async () => {
      if (socket !== ws) return
      clearTimeout(opening)
      lastSeen = Date.now()
      heartbeat(ws)
      try {
        await handlers.subscribe(<T>(body: object) => send<T>(ws, body))
        if (socket !== ws) return
        failures = 0
        ready = true
        handlers.status(true)
      } catch {
        if (socket === ws) lost()
      }
    }
    ws.onmessage = (event) => {
      if (socket !== ws) return
      let data
      try {
        data = JSON.parse(event.data)
      } catch {
        lost()
        return
      }
      if (!data || typeof data !== "object") {
        lost()
        return
      }
      lastSeen = Date.now()
      heartbeat(ws)
      if (data.event === "pong") return
      if (data.event === "state" || data.event === "reset" || data.event === "lobby") {
        if (data.body && typeof data.body === "object") handlers.receive(data)
        return
      }
      const item = pending.get(data.id)
      if (!item) return
      if (!Number.isInteger(data.status) || !data.body || typeof data.body !== "object") {
        lost()
        return
      }
      clearTimeout(item.timer)
      pending.delete(data.id)
      if (data.status >= 200 && data.status < 300) item.resolve(data.body)
      else if (data.status >= 500) {
        item.reject(unavailable())
        lost()
      } else
        item.reject(
          new GameError(
            typeof data.body.error === "string" ? data.body.error : "Action unavailable.",
          ),
        )
    }
  }

  function reconnect() {
    if (stopped) return
    disconnect()
    connect()
  }
  function hide() {
    suspended = true
    disconnect()
  }
  function leaveNetwork() {
    offline = true
    disconnect()
  }
  function resume() {
    suspended = false
    connect()
  }
  function rejoin() {
    offline = false
    connect()
  }
  function visible() {
    if (document.hidden) return
    if (!socket) connect()
    else if (socket.readyState === WebSocket.OPEN && Date.now() - lastSeen > 35000) reconnect()
  }

  window.addEventListener("pagehide", hide)
  window.addEventListener("pageshow", resume)
  window.addEventListener("offline", leaveNetwork)
  window.addEventListener("online", rejoin)
  document.addEventListener("visibilitychange", visible)
  connect()
  return {
    get ready() {
      return ready
    },
    request<T>(body: object): Promise<T> {
      return ready && socket ? send<T>(socket, body) : Promise.reject(unavailable())
    },
    reconnect,
    close() {
      stopped = true
      disconnect()
      window.removeEventListener("pagehide", hide)
      window.removeEventListener("pageshow", resume)
      window.removeEventListener("offline", leaveNetwork)
      window.removeEventListener("online", rejoin)
      document.removeEventListener("visibilitychange", visible)
    },
  }
}

export type GameSocket = ReturnType<typeof gameSocket>
