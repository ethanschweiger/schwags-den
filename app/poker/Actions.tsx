import { type State } from "../../lib/engine.ts"
import { value, cents, money } from "../../lib/shared.ts"
import { type SendFn } from "./types.ts"
import { Minus, Plus } from "lucide-react"
import { useState } from "react"

export function Actions({ s, send, busy }: { s: State; send: SendFn; busy: boolean }) {
  const h = s.hand!,
    a = h.legal!
  const [bet, setBet] = useState(value(a.min))
  const total = cents(bet)
  const choose = (amt: number) => setBet(value(Math.max(a.min, Math.min(a.max, amt))))
  const act = (kind: string, target?: number) =>
    send({ type: "act", kind, target, seq: h.seq, num: h.num })
  return (
    <div className="actions">
      <div className="row core">
        <button className="fold" disabled={busy} onClick={() => act("fold")}>
          Fold
        </button>
        <button disabled={busy} onClick={() => act(a.call ? "call" : "check")}>
          {a.call ? "Call " + money(a.call) : "Check"}
        </button>
      </div>
      {a.raise && (
        <div className="betting">
          <div className="row presets">
            {[1 / 3, 0.5, 0.75, 1].map((f, i) => (
              <button key={i} onClick={() => choose(a.high + Math.floor((a.potTo - a.high) * f))}>
                {["⅓", "½", "¾", "Pot"][i]}
              </button>
            ))}
            <button onClick={() => choose(a.max)}>{a.max === a.allIn ? "All-in" : "Max"}</button>
          </div>
          <div className="row slide">
            <button
              className="icon"
              onClick={() => choose(total - h.opts.bb)}
              aria-label="Decrease"
            >
              <Minus />
            </button>
            <input
              type="range"
              min={a.min}
              max={a.max}
              value={Math.max(a.min, total)}
              aria-label="Bet slider"
              onChange={(e) => choose(+e.target.value)}
            />
            <button
              className="icon"
              onClick={() => choose(total + h.opts.bb)}
              aria-label="Increase"
            >
              <Plus />
            </button>
            <input
              className="little"
              type="number"
              inputMode="decimal"
              step=".01"
              value={bet}
              aria-label="Bet total"
              min={value(a.min)}
              max={value(a.max)}
              onChange={(e) => setBet(e.target.value)}
            />
          </div>
        </div>
      )}
      {a.raise && (
        <button
          className="primary"
          disabled={total < a.min || total > a.max || busy}
          onClick={() => act("raise", total)}
        >
          {total === a.allIn ? "All-in" : a.high ? "Raise to" : "Bet"} {total >= 0 && money(total)}
        </button>
      )}
    </div>
  )
}
