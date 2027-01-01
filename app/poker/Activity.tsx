import { type State } from "../../lib/engine.ts"
import { type SendFn } from "./types.ts"
import { Send } from "lucide-react"
import { useState, useRef, useEffect } from "react"

export function HistoryPanel({ table }: { table: State }) {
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
        {[table.log, table.history, table.ledger][which].length ? (
          [table.log, table.history, table.ledger][which].map((event, i) => (
            <div key={i}>{event}</div>
          ))
        ) : (
          <p>No entries yet.</p>
        )}
      </div>
    </>
  )
}

export function Chat({ table, send }: { table: State; send: SendFn }) {
  const [msg, write] = useState(""),
    messages = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight
  }, [table.chat.at(-1)?.at])
  return (
    <>
      <div className="events" ref={messages}>
        {table.chat.length ? (
          table.chat.map((message, i) => (
            <div key={i}>
              <b>{message.name}</b> &nbsp; {message.text}
            </div>
          ))
        ) : (
          <p>Say hello to your table.</p>
        )}
      </div>
      <div className="seatpick">
        {["👍", "🔥", "😂", "👏", "😮", "🫡"].map((emoji) => (
          <button key={emoji} onClick={() => send({ type: "chat", text: emoji })}>
            {emoji}
          </button>
        ))}
      </div>
      <form
        className="row"
        onSubmit={async (event) => {
          event.preventDefault()
          if (msg.trim() && (await send({ type: "chat", text: msg }))) write("")
        }}
      >
        <input
          maxLength={240}
          value={msg}
          onChange={(event) => write(event.target.value)}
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
