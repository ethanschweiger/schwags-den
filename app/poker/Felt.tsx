import { type State } from "../../lib/engine.ts"
import { capacity, money, roundNames } from "../../lib/shared.ts"
import { rabbitDelay } from "../../lib/table-sound.ts"
import { Card } from "../Personal.tsx"
import { Avatar } from "./Identity.tsx"
import { type Panel, type SendFn } from "./types.ts"
import { Spade, Link2, Coins, Plus, Crown, Hand } from "lucide-react"
import { useState, useEffect, useRef, type CSSProperties } from "react"

const placements: Record<number, number[][]> = {
  2: [
    [50, 100],
    [50, 0],
  ],
  3: [
    [50, 100],
    [9, 19],
    [91, 19],
  ],
  4: [
    [50, 100],
    [0, 50],
    [50, 0],
    [100, 50],
  ],
  5: [
    [50, 100],
    [3, 68],
    [24, 0],
    [76, 0],
    [97, 68],
  ],
  6: [
    [50, 100],
    [8, 85],
    [8, 15],
    [50, 0],
    [92, 15],
    [92, 85],
  ],
  7: [
    [50, 100],
    [15, 95],
    [0, 50],
    [24, 0],
    [76, 0],
    [100, 50],
    [85, 95],
  ],
  8: [
    [50, 100],
    [18, 98],
    [0, 50],
    [18, 2],
    [50, 0],
    [82, 2],
    [100, 50],
    [82, 98],
  ],
  9: [
    [50, 100],
    [19, 98],
    [0, 56],
    [10, 11],
    [36, 0],
    [64, 0],
    [90, 11],
    [100, 56],
    [81, 98],
  ],
}

export function Countdown({ end, offset }: { end: number; offset: number }) {
  const [t, set] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => set(Date.now()), 250)
    return () => clearInterval(id)
  }, [])
  return <span className="clock">{Math.max(0, Math.ceil((end - t - offset) / 1000))}s</span>
}

export function Felt({
  s,
  open,
  send,
  offset,
  busy,
  watchName,
}: {
  s: State
  open: (p: Panel) => void
  send: SendFn
  offset: number
  busy: boolean
  watchName: string
}) {
  const h = s.hand
  const seated = s.players.filter((p) => !p.gone)
  const inHand = h?.seats.map((t) => s.players.find((p) => p.id === t.id)!) ?? []
  // Watchers see all physical chairs, including anyone waiting for the next deal.
  const atTable = s.spectator || !h || !inHand.some((p) => p.id === s.me)
  const ring = atTable ? seated : inHand
  const mine = ring.find((p) => p.id === s.me)
  const coords =
    placements[
      atTable
        ? Math.max(
            capacity(s.next),
            ...ring.map((p) => p.position + 1),
            ...(h?.phase !== "done" ? inHand.map((p) => p.position + 1) : []),
          )
        : ring.length
    ]
  const first = atTable
    ? (mine?.position ?? 0)
    : Math.max(
        0,
        ring.findIndex((p) => p.id === s.me),
      )
  const positions = coords.map((_, j) => (first + j) % coords.length)
  const group = positions.map((pos) =>
    atTable
      ? (seated.find((p) => p.position === pos) ??
        (h?.phase !== "done" ? inHand.find((p) => p.position === pos) : undefined))
      : inHand[pos],
  )
  const [animate, set] = useState(0),
    prev = useRef(h?.phase)
  useEffect(() => {
    if (h?.phase === "done" && prev.current !== "done") set(h.num)
    prev.current = h?.phase
  }, [h?.phase, h?.num])
  return (
    <div className="stage">
      <div className="felt">
        <div className="center">
          {!h ? (
            <>
              <Spade className="watermark" fill="currentColor" />
              <h2>
                {s.funded >= 2
                  ? "Ready to deal"
                  : seated.length === 1 && !s.spectator
                    ? "Invite your friends"
                    : "Waiting for stacks"}
              </h2>
              {s.spectator ? (
                <span className="openCount">
                  {s.openPositions.length === 0
                    ? "Table full"
                    : s.openPositions.length === 1
                      ? "1 open seat"
                      : s.openPositions.length + " open seats"}
                </span>
              ) : (
                <button className="secondary" onClick={() => open("invite")}>
                  <Link2 />
                  Invite players
                </button>
              )}
            </>
          ) : (
            <>
              <div className="pot">
                <Coins />
                {h.phase === "done" ? "Total pot" : "Pot"} <b>{money(h.pot)}</b>
                {h.rabbit && <span className="rabbitLabel">Rabbit hunt</span>}
              </div>
              <div className={"boards b" + h.boards.length}>
                {h.boards.map((board, j) => (
                  <div key={j} className="board">
                    {h.boards.length > 1 && <small>{j + 1}</small>}
                    {Array.from({ length: 5 }, (_, k) =>
                      h.rabbit && k >= [0, 3, 4, 5][h.street] ? (
                        <span
                          className="rabbitCard"
                          style={{ animationDelay: rabbitDelay(h.street, k) + "ms" }}
                          key={h.num + "-" + k}
                          title="Rabbit hunt · not in play"
                        >
                          <Card id={board[k]} />
                        </span>
                      ) : (
                        <Card key={k} id={board[k] ?? -2} />
                      ),
                    )}
                  </div>
                ))}
              </div>
              {h.phase === "done" ? (
                <div className="results">
                  {h.seats
                    .filter((t) => t.prize > 0)
                    .map((t) => (
                      <span key={t.id}>
                        {s.players.find((p) => p.id === t.id)?.name} +{money(t.prize)}
                      </span>
                    ))}
                </div>
              ) : (
                <small>
                  {h.bomb ? (h.opts.double ? "Double-board bomb · " : "Bomb pot · ") : ""}
                  {roundNames[h.street]}
                </small>
              )}
            </>
          )}
        </div>
        {coords.map(([x, y], j) => {
          const p = group[j],
            t = h?.seats.find((t) => t.id === p?.id)
          const style = { left: x + "%", top: y + "%" }
          const position = positions[j]
          if (!p && !s.openPositions.includes(position)) return null
          if (!p && s.spectator)
            return (
              <button
                key={"chair-" + position}
                className="vacant takeSeat"
                style={style}
                aria-label={"Sit in seat " + (position + 1)}
                title={"Sit in seat " + (position + 1)}
                disabled={busy}
                onClick={() => send({ type: "join", position, name: watchName })}
              >
                <Plus />
                <span>Sit</span>
              </button>
            )
          if (!p)
            return (
              <button
                className="vacant"
                key={j}
                style={style}
                title="Invite player"
                onClick={() => open("invite")}
              >
                <Plus />
              </button>
            )
          return (
            <div
              className={
                "seat " +
                (h?.actor === p.id && !s.pause ? "current " : "") +
                (t?.fold ? "folded " : "") +
                (p.id === s.me ? "mine" : "")
              }
              key={p.id}
              style={style}
            >
              {t && p.id !== s.me && (
                <div className="others">
                  {t.cards.map((c, k) => (
                    <Card key={k} id={c} />
                  ))}
                </div>
              )}
              <button className="identity" onClick={() => open("players")}>
                <Avatar p={p} />
                <div className="info">
                  <strong>
                    {s.host === p.id && <Crown />}
                    {s.standing.includes(p.id) && <Hand />}
                    <span title={p.name}>{p.id === s.me ? "You" : p.name}</span>
                  </strong>
                  <span>
                    {p.gone
                      ? "Left"
                      : p.sit && (!h || h.phase === "done")
                        ? "Sitting out"
                        : p.stack
                          ? money(p.stack)
                          : t && !t.fold && h?.phase !== "done"
                            ? "All-in"
                            : "0"}
                  </span>
                </div>
                {h && p.id === s.button && <b className="dealer">D</b>}
              </button>
              {h?.actor === p.id && !s.pause ? (
                <span className="turnflag" role="status">
                  {p.id === s.me ? "Your turn" : "To act"}
                  {!!h.until && <Countdown end={h.until} offset={offset} />}
                </span>
              ) : t && h?.phase !== "done" && t.label ? (
                <span className="tag">{t.label}</span>
              ) : null}
            </div>
          )
        })}
        {animate === h?.num &&
          group.map((p, j) =>
            !p || !h.seats.find((t) => t.id === p.id)?.prize ? null : (
              <span
                key={p.id}
                className="flight"
                style={
                  { "--toX": coords[j][0] + "%", "--toY": coords[j][1] + "%" } as CSSProperties
                }
              >
                <i />
                <i />
                <i />
              </span>
            ),
          )}
      </div>
    </div>
  )
}
