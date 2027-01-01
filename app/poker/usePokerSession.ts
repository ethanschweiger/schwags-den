import { type State } from "../../lib/engine.ts"
import { GameError, type GameSocket, type RequestGame, gameSocket } from "../../lib/socket.ts"
import { unlock } from "../../lib/table-sound.ts"
import { type Panel, type SendFn } from "./types.ts"
import { useNotices } from "./useNotices.ts"
import { useState, useRef, useEffect } from "react"

import { fresh } from "./credentials.ts"
type TableReply = State & { same?: boolean; left?: boolean }

const seatGone = (error: unknown) =>
  error instanceof GameError &&
  /no longer seated|has closed|No table|valid six-character|expired/i.test(error.message)

export function usePokerSession(code: string) {
  const [table, set] = useState<State | null>(null),
    [panel, open] = useState<Panel>(""),
    [busy, lock] = useState(false),
    [online, onlineSet] = useState(true)
  const [watchName, setWatchName] = useState("")
  const socket = useRef<GameSocket | null>(null)
  // An interrupted join may already have claimed a chair. Recover with a
  // read-only sync using that key before falling back to spectator mode.
  const seating = useRef<{ key: string; code?: string; name?: string } | null>(null)
  const key = useRef(""),
    pending = useRef(false),
    state = useRef<State | null>(null),
    offset = useRef(0)
  const { toast, note, notify } = useNotices()
  const reset = (code: string, message = "") => {
    sessionStorage.removeItem("watch-" + code)
    if (localStorage.getItem("rc-" + code) === key.current) localStorage.removeItem("rc-" + code)
    seating.current = null
    key.current = ""
    state.current = null
    set(null)
    open("")
    if (message) sessionStorage.setItem("room-notice", message)
    socket.current?.close()
    location.replace("/")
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
          reset(active.code, (error as Error).message)
          return
        }
      }
      if (await recoverSeat(code)) return
      const saved = localStorage.getItem("rc-" + code)
      const watching = sessionStorage.getItem("watch-" + code)
      try {
        if (!saved && !watching) {
          await request({ type: "seats", code, key: fresh() })
          return
        }
        const keyNow = saved || fresh()
        const reply = await request<State>({ type: saved ? "sync" : "watch", key: keyNow, code })
        enter(reply, keyNow, reply.spectator ? watching || undefined : undefined)
      } catch (error) {
        if (!seatGone(error)) throw error
        localStorage.removeItem("rc-" + code)
        sessionStorage.removeItem("watch-" + code)
        if (!saved || !/no longer seated/i.test((error as Error).message))
          reset(code, (error as Error).message)
      }
    }
    const client = gameSocket<State>(
      "/api/table",
      {
        subscribe,
        status: onlineSet,
        receive(message) {
          const current = state.current
          if (message.event === "lobby") return
          if (current && current.code === message.body.code) {
            if (message.event === "reset") {
              reset(current.code, message.body.error)
            } else if (
              message.body.spectator === current.spectator &&
              message.body.me === current.me
            ) {
              apply(message.body)
            }
          }
        },
      },
      code,
    )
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
    if (data.type === "join") seating.current = { key: seatKey, code: table?.code, name: data.name }
    try {
      const reply = await client.request<TableReply>({
        key: seatKey,
        code: table?.code,
        rev: table?.rev,
        ...data,
      })
      if (socket.current !== client || (table && state.current?.code !== table.code)) return false
      if (reply.left) {
        reset(table!.code)
        return true
      }
      if (!table || data.type === "join") {
        enter(reply, seatKey, data.name)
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
    panel,
    open,
    busy,
    toast,
    notify,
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
