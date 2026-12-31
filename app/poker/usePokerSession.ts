import { type State } from "../../lib/engine.ts"
import { GameError, type GameSocket, type RequestGame, gameSocket } from "../../lib/socket.ts"
import { unlock } from "../../lib/table-sound.ts"
import { type Panel, type SendFn } from "./types.ts"
import { useNotices } from "./useNotices.ts"
import { useState, useRef, useEffect } from "react"

function fresh() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("")
}

type TableReply = State & { same?: boolean; left?: boolean }

const seatGone = (error: unknown) =>
  error instanceof GameError &&
  /no longer seated|has closed|No table|valid six-character|expired/i.test(error.message)

export function usePokerSession() {
  const [table, set] = useState<State | null>(null),
    [allowed, allow] = useState(false),
    [invite, prefill] = useState(""),
    [panel, open] = useState<Panel>(""),
    [busy, lock] = useState(false),
    [online, onlineSet] = useState(true)
  const [watchName, setWatchName] = useState("")
  const claiming = useRef(false),
    socket = useRef<GameSocket | null>(null)
  // An interrupted join may already have claimed a chair. Recover with a
  // read-only sync using that key before falling back to spectator mode.
  const seating = useRef<{ key: string; code?: string; name?: string } | null>(null)
  const key = useRef(""),
    pending = useRef(false),
    state = useRef<State | null>(null),
    offset = useRef(0)
  const { toast, note, notify } = useNotices()
  const reset = (code: string, reconnect = true) => {
    sessionStorage.removeItem("watch-" + code)
    if (localStorage.getItem("rc-" + code) === key.current) localStorage.removeItem("rc-" + code)
    seating.current = null
    key.current = ""
    state.current = null
    set(null)
    open("")
    prefill("")
    history.replaceState(null, "", "/")
    if (reconnect) socket.current?.reconnect()
  }
  // A late spectator reply must not replace the private view after taking a seat.
  const apply = (reply: State) => {
    const previous = state.current
    if (
      previous &&
      (previous.code !== reply.code ||
        previous.rev > reply.rev ||
        (!previous.spectator && reply.spectator))
    )
      return
    state.current = reply
    offset.current = reply.now - Date.now()
    set(reply)
  }
  const enter = (reply: State, seatKey: string, name?: string) => {
    key.current = seatKey
    claiming.current = false
    seating.current = null
    if (reply.spectator) {
      setWatchName(name || "")
      sessionStorage.setItem("watch-" + reply.code, name || "")
    } else {
      localStorage.setItem("rc-" + reply.code, seatKey)
      sessionStorage.removeItem("watch-" + reply.code)
    }
    if (name) localStorage.setItem("rc-name", name)
    apply(reply)
  }
  useEffect(() => {
    window.addEventListener("pointerdown", unlock)
    window.addEventListener("click", unlock)
    window.addEventListener("keydown", unlock)
    const fragment = new URLSearchParams(location.hash.slice(1)).get("host")
    if (fragment && /^[a-f0-9]{64}$/.test(fragment)) {
      claiming.current = true
      localStorage.setItem("sd-owner", fragment)
      history.replaceState(null, "", "/")
    }
    return () => {
      window.removeEventListener("pointerdown", unlock)
      window.removeEventListener("click", unlock)
      window.removeEventListener("keydown", unlock)
    }
  }, [])
  useEffect(() => {
    async function subscribe(request: RequestGame) {
      async function recoverSeat(code: string) {
        const attempt = seating.current
        if (!attempt || (attempt.code && attempt.code !== code)) return false
        try {
          const seat = await request<State>({ type: "sync", code, key: attempt.key })
          enter(seat, attempt.key, attempt.name)
          return true
        } catch (error) {
          if (!seatGone(error)) throw error
          seating.current = null
          return false
        }
      }
      const active = state.current
      if (active) {
        if (active.spectator && (await recoverSeat(active.code))) return
        try {
          const reply = await request<State>({
            type: active.spectator ? "watch" : "sync",
            code: active.code,
            key: key.current,
          })
          if (state.current?.code === active.code) apply(reply)
          return
        } catch (error) {
          if (!seatGone(error)) throw error
          reset(active.code, false)
          notify((error as Error).message)
        }
      }

      const owner = localStorage.getItem("sd-owner") || undefined
      const data = await request<{ code: string; hostAllowed: boolean }>({
        type: "lobby",
        key: fresh(),
        owner,
      })
      let legacy = new URLSearchParams(location.search).get("room")?.toUpperCase()
      if (legacy && legacy !== data.code) {
        try {
          await request({ type: "seats", code: legacy, key: fresh() })
        } catch (error) {
          if (!seatGone(error)) throw error
          localStorage.removeItem("rc-" + legacy)
          sessionStorage.removeItem("watch-" + legacy)
          history.replaceState(null, "", "/")
          legacy = undefined
        }
      }
      const code = legacy || data.code
      allow(data.hostAllowed)
      prefill(code)
      if (!data.code) claiming.current = false
      if (!code) {
        seating.current = null
        return
      }
      if (await recoverSeat(code)) return
      const saved = localStorage.getItem("rc-" + code)
      const watching = sessionStorage.getItem("watch-" + code)
      const restore = claiming.current && data.hostAllowed && !legacy
      if (!saved && !restore && !watching) return
      const keyNow = restore || !saved ? fresh() : saved
      if (restore) {
        claiming.current = false
        seating.current = { key: keyNow, code }
      }
      try {
        const reply = await request<State>({
          type: restore ? "restore" : saved ? "sync" : "watch",
          key: keyNow,
          code,
          owner: restore ? owner : undefined,
        })
        enter(reply, keyNow, reply.spectator ? watching || undefined : undefined)
      } catch (error) {
        if (!seatGone(error)) throw error
        seating.current = null
        localStorage.removeItem("rc-" + code)
        sessionStorage.removeItem("watch-" + code)
        if (legacy) history.replaceState(null, "", "/")
      }
    }
    const client = gameSocket<State>("/api/table", {
      subscribe,
      status: onlineSet,
      receive(message) {
        const current = state.current
        if (message.event === "lobby") {
          if (!current) prefill(message.body.code)
        } else if (current && current.code === message.body.code) {
          if (message.event === "reset") {
            reset(current.code)
            notify(message.body.error)
          } else if (
            message.body.spectator === current.spectator &&
            message.body.me === current.me
          ) {
            apply(message.body)
          }
        }
      },
    })
    socket.current = client
    let syncing = false
    const heartbeat = window.setInterval(async () => {
      const active = state.current
      if (!active || active.spectator || active.host !== active.me || !client.ready || syncing)
        return
      syncing = true
      try {
        const reply = await client.request<TableReply>({
          type: "sync",
          key: key.current,
          code: active.code,
          rev: active.rev,
        })
        if (socket.current === client && state.current?.code === active.code && !reply.same)
          apply(reply)
      } catch (error) {
        if (socket.current !== client || state.current?.code !== active.code) return
        if (seatGone(error)) {
          reset(active.code)
          notify((error as Error).message)
        } else if (error instanceof GameError) client.reconnect()
      } finally {
        syncing = false
      }
    }, 7000)
    return () => {
      socket.current = null
      clearInterval(heartbeat)
      client.close()
    }
  }, [])
  const send: SendFn = async (data) => {
    if (pending.current) return false
    if (table?.spectator && data.type === "leave") {
      reset(table.code)
      return true
    }
    const client = socket.current
    if (!client?.ready) {
      notify("Reconnecting…")
      return false
    }
    pending.current = true
    lock(true)
    note("")
    const seatKey = table ? key.current : fresh()
    if (data.type === "join" || data.type === "create")
      seating.current = { key: seatKey, code: table?.code, name: data.name }
    try {
      const reply = await client.request<TableReply>({
        key: seatKey,
        code: table?.code,
        rev: table?.rev,
        ...data,
        owner: data.type === "create" ? localStorage.getItem("sd-owner") || undefined : undefined,
      })
      if (socket.current !== client || (table && state.current?.code !== table.code)) return false
      if (reply.left) {
        reset(table!.code)
        return true
      }
      if (!table || data.type === "join") {
        enter(reply, seatKey, data.name)
        if (!location.search) history.replaceState(null, "", "/")
      } else apply(reply)
      return true
    } catch (error) {
      if (socket.current !== client || (table && state.current?.code !== table.code)) return false
      if (error instanceof GameError) seating.current = null
      const message = (error as Error).message
      if (data.type === "join" && /name/i.test(message)) open("name")
      if (seatGone(error) && (table?.code || data.code)) reset(table?.code || data.code!)
      notify(message)
      return false
    } finally {
      pending.current = false
      if (socket.current === client) lock(false)
    }
  }
  const submit: SendFn = async (data) => {
    const ok = await send(data)
    if (ok) open("")
    return ok
  }
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify("Copied to clipboard")
    } catch {
      notify("Select the link to copy it.")
    }
  }
  const recover = async () => {
    if (!table) return
    const current = key.current
    const client = socket.current
    if (!client?.ready) throw new Error("Reconnecting…")
    const latest = await client.request<State>({
      type: table.spectator ? "watch" : "sync",
      code: table.code,
      key: current,
    })
    if (current === key.current && state.current?.code === table.code) apply(latest)
  }
  const rename = (name: string) => {
    if (!table) return
    setWatchName(name)
    sessionStorage.setItem("watch-" + table.code, name)
    localStorage.setItem("rc-name", name)
    note("")
    open("")
  }
  return {
    table,
    allowed,
    invite,
    panel,
    open,
    busy,
    toast,
    online,
    watchName,
    send,
    submit,
    copy,
    recover,
    rename,
    offset: offset.current,
  }
}
