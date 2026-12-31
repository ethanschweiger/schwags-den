import { type State } from "../../lib/engine.ts"
import { GameError, type GameSocket, type RequestGame, gameSocket } from "../../lib/socket.ts"
import { unlock } from "../../lib/table-sound.ts"
import { type Panel, type SendFn } from "./types.ts"
import { useNotices } from "./useNotices.ts"
import { useState, useRef, useEffect } from "react"

function fresh() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("")
}

type TableReply = State & { same?: boolean; left?: boolean }

const seatGone = (error: unknown) =>
  error instanceof GameError &&
  /no longer seated|has closed|No table|valid six-character|expired/i.test(error.message)

export function usePokerSession() {
  const [s, set] = useState<State | null>(null),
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
  const apply = (r: State) => {
    const previous = state.current
    if (
      previous &&
      (previous.code !== r.code || previous.rev > r.rev || (!previous.spectator && r.spectator))
    )
      return
    state.current = r
    offset.current = r.now - Date.now()
    set(r)
  }
  const enter = (r: State, k: string, name?: string) => {
    key.current = k
    claiming.current = false
    seating.current = null
    if (r.spectator) {
      setWatchName(name || "")
      sessionStorage.setItem("watch-" + r.code, name || "")
    } else {
      localStorage.setItem("rc-" + r.code, k)
      sessionStorage.removeItem("watch-" + r.code)
    }
    if (name) localStorage.setItem("rc-name", name)
    apply(r)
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
        } catch (e) {
          if (!seatGone(e)) throw e
          seating.current = null
          return false
        }
      }
      const active = state.current
      if (active) {
        if (active.spectator && (await recoverSeat(active.code))) return
        try {
          const r = await request<State>({
            type: active.spectator ? "watch" : "sync",
            code: active.code,
            key: key.current,
          })
          if (state.current?.code === active.code) apply(r)
          return
        } catch (e) {
          if (!seatGone(e)) throw e
          reset(active.code, false)
          notify((e as Error).message)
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
        } catch (e) {
          if (!seatGone(e)) throw e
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
        const r = await request<State>({
          type: restore ? "restore" : saved ? "sync" : "watch",
          key: keyNow,
          code,
          owner: restore ? owner : undefined,
        })
        enter(r, keyNow, r.spectator ? watching || undefined : undefined)
      } catch (e) {
        if (!seatGone(e)) throw e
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
        const r = await client.request<TableReply>({
          type: "sync",
          key: key.current,
          code: active.code,
          rev: active.rev,
        })
        if (socket.current === client && state.current?.code === active.code && !r.same) apply(r)
      } catch (e) {
        if (socket.current !== client || state.current?.code !== active.code) return
        if (seatGone(e)) {
          reset(active.code)
          notify((e as Error).message)
        } else if (e instanceof GameError) client.reconnect()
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
    if (s?.spectator && data.type === "leave") {
      reset(s.code)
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
    const k = s ? key.current : fresh()
    if (data.type === "join" || data.type === "create")
      seating.current = { key: k, code: s?.code, name: data.name }
    try {
      const r = await client.request<TableReply>({
        key: k,
        code: s?.code,
        rev: s?.rev,
        ...data,
        owner: data.type === "create" ? localStorage.getItem("sd-owner") || undefined : undefined,
      })
      if (socket.current !== client || (s && state.current?.code !== s.code)) return false
      if (r.left) {
        reset(s!.code)
        return true
      }
      if (!s || data.type === "join") {
        enter(r, k, data.name)
        if (!location.search) history.replaceState(null, "", "/")
      } else apply(r)
      return true
    } catch (e) {
      if (socket.current !== client || (s && state.current?.code !== s.code)) return false
      if (e instanceof GameError) seating.current = null
      const message = (e as Error).message
      if (data.type === "join" && /name/i.test(message)) open("name")
      if (seatGone(e) && (s?.code || data.code)) reset(s?.code || data.code!)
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
  const copy = async (t: string) => {
    try {
      await navigator.clipboard.writeText(t)
      notify("Copied to clipboard")
    } catch {
      notify("Select the link to copy it.")
    }
  }
  const recover = async () => {
    if (!s) return
    const current = key.current
    const client = socket.current
    if (!client?.ready) throw new Error("Reconnecting…")
    const latest = await client.request<State>({
      type: s.spectator ? "watch" : "sync",
      code: s.code,
      key: current,
    })
    if (current === key.current && state.current?.code === s.code) apply(latest)
  }
  const rename = (name: string) => {
    if (!s) return
    setWatchName(name)
    sessionStorage.setItem("watch-" + s.code, name)
    localStorage.setItem("rc-name", name)
    note("")
    open("")
  }
  return {
    s,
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
