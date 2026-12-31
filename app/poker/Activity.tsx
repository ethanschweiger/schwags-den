import { type State } from "../../lib/engine.ts"
import { type SendFn } from "./types.ts"
import { Send } from "lucide-react"
import { useState, useRef, useEffect } from "react"

export function HistoryPanel({ s }: { s: State }) {
  const [which, show] = useState(0)
  return (
    <>
      <div className="seatpick">
        {["Activity", "Hands", "Ledger"].map((tab, i) => (
          <button key={tab} aria-pressed={which === i} onClick={() => show(i)}>
            {tab}
          </button>
        ))}
      </div>
      <div className="events">
        {[s.log, s.history, s.ledger][which].length ? (
          [s.log, s.history, s.ledger][which].map((event, i) => <div key={i}>{event}</div>)
        ) : (
          <p>No entries yet.</p>
        )}
      </div>
    </>
  )
}

export function Chat({ s, send }: { s: State; send: SendFn }) {
  const [msg, write] = useState(""),
    messages = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight
  }, [s.chat.at(-1)?.at])
  return (
    <>
      <div className="events" ref={messages}>
        {s.chat.length ? (
          s.chat.map((m, i) => (
            <div key={i}>
              <b>{m.name}</b> &nbsp; {m.text}
            </div>
          ))
        ) : (
          <p>Say hello to your table.</p>
        )}
      </div>
      <div className="seatpick">
        {["👍", "🔥", "😂", "👏", "😮", "🫡"].map((t) => (
          <button key={t} onClick={() => send({ type: "chat", text: t })}>
            {t}
          </button>
        ))}
      </div>
      <form
        className="row"
        onSubmit={async (e) => {
          e.preventDefault()
          if (msg.trim() && (await send({ type: "chat", text: msg }))) write("")
        }}
      >
        <input
          maxLength={240}
          value={msg}
          onChange={(e) => write(e.target.value)}
          placeholder="Message the table"
          aria-label="Chat message"
        />
        <button aria-label="Send">
          <Send />
        </button>
      </form>
    </>
  )
}
