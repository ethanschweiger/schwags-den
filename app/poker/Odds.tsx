import { type State } from "../../lib/engine.ts"
import oddsWorkerURL from "../../lib/odds-worker.ts?worker&url"
import { money } from "../../lib/shared.ts"
import { type HandView, type SendFn } from "./types.ts"
import { Component, type ReactNode, useState, useEffect } from "react"

export class EquityBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? <small>Equity unavailable</small> : this.props.children
  }
}

export function Odds({ hand, table }: { hand: HandView; table: State }) {
  const live = hand.seats.filter((seat) => !seat.fold)
  const ready = live.every((seat) => seat.shown.every(Boolean))
  const [pct, set] = useState<number[][]>([]),
    [failed, fail] = useState(false)
  useEffect(() => {
    if (!ready) return
    let worker: Worker | undefined
    let active = true
    const unavailable = () => {
      if (active) fail(true)
      worker?.terminate()
    }
    try {
      const url = new URL(oddsWorkerURL, location.origin)
      if (url.origin !== location.origin) throw Error("Invalid equity worker URL")
      worker = new Worker(url, { type: "module" })
      worker.onerror = (event) => {
        event.preventDefault()
        unavailable()
      }
      worker.onmessageerror = unavailable
      worker.onmessage = (event) => {
        if (!active) return
        const rows = event.data?.percent
        if (
          !Array.isArray(rows) ||
          rows.length !== hand.portions.length ||
          !rows.every(
            (row) => Array.isArray(row) && row.length === live.length && row.every(Number.isFinite),
          )
        )
          return unavailable()
        set(rows)
        worker?.terminate()
      }
      worker.postMessage({
        hands: live.map((seat) => seat.cards),
        boards: hand.runStart,
        groups: hand.portions.map((portion) =>
          portion.ids.map((id) => live.findIndex((seat) => seat.id === id)),
        ),
        dead: hand.seats
          .filter((seat) => seat.fold)
          .flatMap((seat) => seat.cards.filter((_, i) => seat.shown[i])),
      })
    } catch {
      unavailable()
    }
    return () => {
      active = false
      worker?.terminate()
    }
  }, [ready, hand.num])
  if (failed) return <small>Equity unavailable</small>
  if (!ready)
    return hand.phase === "run" ? (
      <small>All-in equity appears when all live hands are shown.</small>
    ) : null
  return (
    <div className="equities">
      {!pct.length
        ? "Calculating equity…"
        : pct.map((row, i) => (
            <small key={i}>
              {i ? "Side " + i : "Main"} ·{" "}
              {live
                .map((seat, j) =>
                  hand.portions[i].ids.includes(seat.id)
                    ? table.players.find((player) => player.id === seat.id)?.name +
                      " " +
                      row[j].toFixed(2) +
                      "%"
                    : "",
                )
                .filter(Boolean)
                .join(" · ")}
            </small>
          ))}
    </div>
  )
}

export function Runouts({ hand, send, host }: { hand: HandView; send: SendFn; host: boolean }) {
  const [choices, choose] = useState<number[]>(
    hand.portions.map((portion) => (portion.ids.length === 1 ? 1 : 0)),
  )
  if (!host) return <div className="wait">All-in · waiting for the host to choose runouts</div>
  const run = (target: number) =>
    send({ type: "run", num: hand.num, target, choices: choices.map((choice) => choice || target) })
  const multiple = hand.portions.filter((portion) => portion.ids.length > 1).length > 1
  return (
    <div className="run">
      {hand.portions.map(
        (part, i) =>
          part.ids.length > 1 && (
            <div className="row" key={i}>
              <strong>
                {i ? "Side " + i : "Main pot"} · {money(part.amount)}
              </strong>
              {[1, 2].map((runs) => (
                <button
                  key={runs}
                  aria-pressed={choices[i] === runs}
                  onClick={() =>
                    multiple
                      ? choose(choices.map((choice, j) => (j === i ? runs : choice)))
                      : run(runs)
                  }
                >
                  Run {runs === 1 ? "once" : "twice"}
                </button>
              ))}
            </div>
          ),
      )}
      {multiple && (
        <button className="primary" disabled={choices.includes(0)} onClick={() => run(1)}>
          Deal boards
        </button>
      )}
    </div>
  )
}
