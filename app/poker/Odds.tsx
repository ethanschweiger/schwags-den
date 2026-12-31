import { type State } from "../../lib/engine.ts"
import oddsWorkerURL from "../../lib/odds-worker.ts?worker&url"
import { money } from "../../lib/shared.ts"
import { type H, type SendFn } from "./types.ts"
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

export function Odds({ h, s }: { h: H; s: State }) {
  const live = h.seats.filter((t) => !t.fold)
  const ready = live.every((t) => t.shown.every(Boolean))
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
      worker.onerror = (e) => {
        e.preventDefault()
        unavailable()
      }
      worker.onmessageerror = unavailable
      worker.onmessage = (e) => {
        if (!active) return
        const rows = e.data?.percent
        if (
          !Array.isArray(rows) ||
          rows.length !== h.portions.length ||
          !rows.every(
            (row) => Array.isArray(row) && row.length === live.length && row.every(Number.isFinite),
          )
        )
          return unavailable()
        set(rows)
        worker?.terminate()
      }
      worker.postMessage({
        hands: live.map((t) => t.cards),
        boards: h.runStart,
        groups: h.portions.map((p) => p.ids.map((id) => live.findIndex((t) => t.id === id))),
        dead: h.seats.filter((t) => t.fold).flatMap((t) => t.cards.filter((_, i) => t.shown[i])),
      })
    } catch {
      unavailable()
    }
    return () => {
      active = false
      worker?.terminate()
    }
  }, [ready, h.num])
  if (failed) return <small>Equity unavailable</small>
  if (!ready)
    return h.phase === "run" ? (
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
                .map((t, j) =>
                  h.portions[i].ids.includes(t.id)
                    ? s.players.find((p) => p.id === t.id)?.name + " " + row[j].toFixed(2) + "%"
                    : "",
                )
                .filter(Boolean)
                .join(" · ")}
            </small>
          ))}
    </div>
  )
}

export function Runouts({ h, send, host }: { h: H; send: SendFn; host: boolean }) {
  const [choices, choose] = useState<number[]>(h.portions.map((p) => (p.ids.length === 1 ? 1 : 0)))
  if (!host) return <div className="wait">All-in · waiting for the host to choose runouts</div>
  const run = (target: number) =>
    send({ type: "run", num: h.num, target, choices: choices.map((c) => c || target) })
  const multiple = h.portions.filter((p) => p.ids.length > 1).length > 1
  return (
    <div className="run">
      {h.portions.map(
        (part, i) =>
          part.ids.length > 1 && (
            <div className="row" key={i}>
              <strong>
                {i ? "Side " + i : "Main pot"} · {money(part.amount)}
              </strong>
              {[1, 2].map((n) => (
                <button
                  key={n}
                  aria-pressed={choices[i] === n}
                  onClick={() =>
                    multiple ? choose(choices.map((v, j) => (j === i ? n : v))) : run(n)
                  }
                >
                  Run {n === 1 ? "once" : "twice"}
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
