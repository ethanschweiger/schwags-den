import { useEffect, useState } from "react"
import {
  type Directory,
  type Listing,
  pokerCode,
  blackjackCode,
  roomPath,
} from "../../lib/rooms.ts"
import { defaultConfig } from "../../lib/shared.ts"
import { Options } from "./Options.tsx"
import { fresh } from "./credentials.ts"
import { Modal, Help } from "./Dialog.tsx"
import { LobbyLayout } from "./Lobby.tsx"

async function request<T>(body: object, blackjack = false): Promise<T> {
  const response = await fetch(blackjack ? "/api/blackjack" : "/api/table", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  })
  const data = (await response.json()) as T & { error?: string }
  if (!response.ok) throw new Error(data.error || "Request failed.")
  return data
}

export function RoomDirectory() {
  const [rooms, setRooms] = useState<Listing[] | null>(null)
  const [tab, select] = useState<"join" | "access" | "tables" | "create">("join")
  const [busy, setBusy] = useState(false)
  const [notice, notify] = useState(() => sessionStorage.getItem("room-notice") || "")
  const [help, showHelp] = useState(false)
  const [code, setCode] = useState("")
  const [name, setName] = useState(() => localStorage.getItem("rc-name") || "")
  const [config, update] = useState(defaultConfig)
  const [blackjack, setBlackjack] = useState(false)

  async function run(task: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    notify("")
    try {
      await task()
    } catch (error) {
      notify(error instanceof Error ? error.message : "Try again.")
    } finally {
      setBusy(false)
    }
  }
  async function list(owner: string) {
    const data = await request<Directory>({ type: "lobby", key: fresh(), owner })
    if (!data.hostAllowed) {
      localStorage.removeItem("sd-owner")
      setRooms(null)
      select("access")
      throw Error("Check your private host key.")
    }
    localStorage.setItem("sd-owner", owner)
    setRooms(data.rooms)
    select("tables")
  }
  useEffect(() => {
    sessionStorage.removeItem("room-notice")
    const saved = localStorage.getItem("sd-owner")
    if (saved) void run(() => list(saved))
  }, [])

  async function host(room?: Listing) {
    const owner = localStorage.getItem("sd-owner")
    const key = fresh()
    if (room && blackjackCode(room.code)) {
      location.assign(roomPath(room.code))
      return
    }
    const body = room
      ? { type: room.closed ? "reopen" : "restore", code: room.code }
      : { type: "create", config, name: name.trim() }
    const data = await request<{ code: string }>({ ...body, key, owner }, !room && blackjack)
    if (pokerCode(data.code)) {
      localStorage.setItem("rc-" + data.code, key)
      if (!room) localStorage.setItem("rc-name", name.trim())
    }
    location.assign(roomPath(data.code))
  }
  return (
    <LobbyLayout help={() => showHelp(true)}>
      <div className="setup">
        <div className="tabs">
          <button
            aria-pressed={tab === "join"}
            disabled={busy}
            onClick={() => {
              select("join")
              notify("")
            }}
          >
            Join
          </button>
          <button
            aria-pressed={tab !== "join"}
            disabled={busy}
            onClick={() => {
              if (rooms) void run(() => list(localStorage.getItem("sd-owner") || ""))
              else {
                select("access")
                notify("")
              }
            }}
          >
            {rooms ? "My tables" : "Host"}
          </button>
        </div>
        {tab === "join" && (
          <form
            className="vertical"
            onSubmit={(event) => {
              event.preventDefault()
              if (!pokerCode(code) && !blackjackCode(code)) {
                notify("Enter a six-character poker code or a seven-character blackjack code.")
                return
              }
              location.assign(roomPath(code))
            }}
          >
            <h2>Join a table</h2>
            <label>
              Room code
              <div className="input">
                <input
                  required
                  value={code}
                  placeholder="Enter the code from your host"
                  autoComplete="off"
                  onChange={(event) => setCode(event.target.value.trim().toUpperCase())}
                />
              </div>
            </label>
            <button className="primary big" disabled={!code || busy}>
              Open table
            </button>
          </form>
        )}
        {tab === "access" && (
          <form
            className="vertical"
            onSubmit={(event) => {
              event.preventDefault()
              const token = String(new FormData(event.currentTarget).get("access") || "").trim()
              event.currentTarget.reset()
              void run(() => list(token))
            }}
          >
            <h2>Host access</h2>
            <label>
              Private host key
              <div className="input">
                <input
                  type="password"
                  name="access"
                  required
                  autoComplete="off"
                  placeholder="Paste your key"
                />
              </div>
            </label>
            <small>Saved on this browser. Share only your table’s invite link.</small>
            <button className="primary" disabled={busy}>
              View my tables
            </button>
          </form>
        )}
        {tab === "tables" && rooms && (
          <>
            <div className="row apart">
              <h2>My tables</h2>
              <button
                disabled={busy}
                onClick={() => void run(() => list(localStorage.getItem("sd-owner") || ""))}
              >
                Refresh
              </button>
            </div>
            <button className="primary" disabled={busy} onClick={() => select("create")}>
              New table
            </button>
            {!rooms.length && <p>No saved tables yet.</p>}
            <div className="roomList">
              {rooms.map((room) => (
                <div key={room.code} className="roomEntry">
                  <div>
                    <b>{room.code}</b>
                    <small>
                      {blackjackCode(room.code) ? "Blackjack" : "Poker"} ·{" "}
                      {room.closed ? "Closed" : "Open"}
                    </small>
                  </div>
                  <button disabled={busy} onClick={() => void run(() => host(room))}>
                    {room.closed ? "Reopen" : "Open"}
                  </button>
                </div>
              ))}
            </div>
            <button
              disabled={busy}
              onClick={() => {
                localStorage.removeItem("sd-owner")
                setRooms(null)
                select("join")
              }}
            >
              Forget host key
            </button>
          </>
        )}
        {tab === "create" && (
          <form
            className="vertical"
            onSubmit={(event) => {
              event.preventDefault()
              void run(() => host())
            }}
          >
            <h2>New table</h2>
            <div className="tabs">
              <button type="button" aria-pressed={!blackjack} onClick={() => setBlackjack(false)}>
                Poker
              </button>
              <button type="button" aria-pressed={blackjack} onClick={() => setBlackjack(true)}>
                Blackjack
              </button>
            </div>
            {blackjack ? (
              <p>
                Start an independent blackjack table. Anyone with the invite can take the dealer
                seat.
              </p>
            ) : (
              <>
                <label>
                  Your name
                  <div className="input">
                    <input
                      value={name}
                      required
                      maxLength={18}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </div>
                </label>
                <Options config={config} update={update} />
              </>
            )}
            <button className="primary big" disabled={busy || (!blackjack && !name.trim())}>
              Create table
            </button>
          </form>
        )}
        {notice && <p role="status">{notice}</p>}
      </div>
      {help && (
        <Modal name="help" close={() => showHelp(false)}>
          <Help />
        </Modal>
      )}
    </LobbyLayout>
  )
}
