import { type State } from "../../lib/engine.ts"
import { value, cents, money } from "../../lib/shared.ts"
import { type SendFn } from "./types.ts"
import { Minus, Plus } from "lucide-react"
import { useState } from "react"

export function Actions({ table, send, busy }: { table: State; send: SendFn; busy: boolean }) {
  const hand = table.hand!,
    limits = hand.legal!
  const [bet, setBet] = useState(value(limits.min))
  const total = cents(bet)
  const choose = (amt: number) => setBet(value(Math.max(limits.min, Math.min(limits.max, amt))))
  const act = (kind: string, target?: number) =>
    send({ type: "act", kind, target, seq: hand.seq, num: hand.num })
  return (
    <div className="actions">
      <div className="row core">
        <button className="fold" disabled={busy} onClick={() => act("fold")}>
          Fold
        </button>
        <button disabled={busy} onClick={() => act(limits.call ? "call" : "check")}>
          {limits.call ? "Call " + money(limits.call) : "Check"}
        </button>
      </div>
      {limits.raise && (
        <div className="betting">
          <div className="row presets">
            {[1 / 3, 0.5, 0.75, 1].map((fraction, i) => (
              <button
                key={i}
                onClick={() =>
                  choose(limits.high + Math.floor((limits.potTo - limits.high) * fraction))
                }
              >
                {["⅓", "½", "¾", "Pot"][i]}
              </button>
            ))}
            <button onClick={() => choose(limits.max)}>
              {limits.max === limits.allIn ? "All-in" : "Max"}
            </button>
          </div>
          <div className="row slide">
            <button
              className="icon"
              onClick={() => choose(total - hand.opts.bb)}
              aria-label="Decrease"
            >
              <Minus />
            </button>
            <input
              type="range"
              min={limits.min}
              max={limits.max}
              value={Math.max(limits.min, total)}
              aria-label="Bet slider"
              onChange={(event) => choose(+event.target.value)}
            />
            <button
              className="icon"
              onClick={() => choose(total + hand.opts.bb)}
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
              min={value(limits.min)}
              max={value(limits.max)}
              onChange={(event) => setBet(event.target.value)}
            />
          </div>
        </div>
      )}
      {limits.raise && (
        <button
          className="primary"
          disabled={total < limits.min || total > limits.max || busy}
          onClick={() => act("raise", total)}
        >
          {total === limits.allIn ? "All-in" : limits.high ? "Raise to" : "Bet"}{" "}
          {total >= 0 && money(total)}
        </button>
      )}
    </div>
  )
}
