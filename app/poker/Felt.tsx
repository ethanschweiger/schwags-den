import { type State } from "../../lib/engine.ts"
import { drawGame, capacity, money, roundNames } from "../../lib/shared.ts"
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
  const [now, set] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => set(Date.now()), 250)
    return () => clearInterval(id)
  }, [])
  return <span className="clock">{Math.max(0, Math.ceil((end - now - offset) / 1000))}s</span>
}

export function Felt({
  table,
  open,
  send,
  offset,
  busy,
  watchName,
}: {
  table: State
  open: (panel: Panel) => void
  send: SendFn
  offset: number
  busy: boolean
  watchName: string
}) {
  const hand = table.hand
  const seated = table.players.filter((player) => !player.gone)
  const inHand =
    hand?.seats.map((seat) => table.players.find((player) => player.id === seat.id)!) ?? []
  // Watchers see all physical chairs, including anyone waiting for the next deal.
  const atTable = table.spectator || !hand || !inHand.some((player) => player.id === table.me)
  const ring = atTable ? seated : inHand
  const mine = ring.find((player) => player.id === table.me)
  const coords =
    placements[
      atTable
        ? Math.max(
            capacity(table.next),
            ...ring.map((player) => player.position + 1),
            ...(hand?.phase !== "done" ? inHand.map((player) => player.position + 1) : []),
          )
        : ring.length
    ]
  const first = atTable
    ? (mine?.position ?? 0)
    : Math.max(
        0,
        ring.findIndex((player) => player.id === table.me),
      )
  const positions = coords.map((_, j) => (first + j) % coords.length)
  const group = positions.map((pos) =>
    atTable
      ? (seated.find((player) => player.position === pos) ??
        (hand?.phase !== "done" ? inHand.find((player) => player.position === pos) : undefined))
      : inHand[pos],
  )
  const [animate, set] = useState(0),
    prev = useRef(hand?.phase)
  useEffect(() => {
    if (hand?.phase === "done" && prev.current !== "done") set(hand.num)
    prev.current = hand?.phase
  }, [hand?.phase, hand?.num])
  return (
    <div className="stage">
      <div className="felt">
        <div className="center">
          {!hand ? (
            <>
              <Spade className="watermark" fill="currentColor" />
              <h2>
                {table.funded >= 2
                  ? "Ready to deal"
                  : seated.length === 1 && !table.spectator
                    ? "Invite your friends"
                    : "Waiting for stacks"}
              </h2>
              {table.spectator ? (
                <span className="openCount">
                  {table.openPositions.length === 0
                    ? "Table full"
                    : table.openPositions.length === 1
                      ? "1 open seat"
                      : table.openPositions.length + " open seats"}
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
                {hand.phase === "done" ? "Total pot" : "Pot"} <b>{money(hand.pot)}</b>
                {hand.rabbit && <span className="rabbitLabel">Rabbit hunt</span>}
              </div>
              {drawGame(hand.opts.game) ? (
                <div className="drawTrack" aria-label="Draw progress">
                  {[1, 2, 3].map((step) => (
                    <span
                      key={step}
                      className={
                        step === hand.street && hand.phase === "draw"
                          ? "active"
                          : step <= hand.street
                            ? "complete"
                            : ""
                      }
                    >
                      Draw {step}
                    </span>
                  ))}
                </div>
              ) : (
                <div className={"boards b" + hand.boards.length}>
                  {hand.boards.map((board, j) => (
                    <div key={j} className="board">
                      {hand.boards.length > 1 && <small>{j + 1}</small>}
                      {Array.from({ length: 5 }, (_, k) =>
                        hand.rabbit && k >= [0, 3, 4, 5][hand.street] ? (
                          <span
                            className="rabbitCard"
                            style={{ animationDelay: rabbitDelay(hand.street, k) + "ms" }}
                            key={hand.num + "-" + k}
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
              )}
              {hand.phase === "done" ? (
                <div className="results">
                  {hand.seats
                    .filter((seat) => seat.prize > 0)
                    .map((seat) => (
                      <span key={seat.id}>
                        {table.players.find((player) => player.id === seat.id)?.name} +
                        {money(seat.prize)}
                      </span>
                    ))}
                </div>
              ) : (
                <small>
                  {hand.bomb ? (hand.opts.double ? "Double-board bomb · " : "Bomb pot · ") : ""}
                  {!drawGame(hand.opts.game)
                    ? roundNames[hand.street]
                    : hand.phase === "draw"
                      ? "Drawing · " + hand.street + " of 3"
                      : ["Opening bets", "After draw 1", "After draw 2", "Final bets"][hand.street]}
                </small>
              )}
            </>
          )}
        </div>
        {coords.map(([x, y], j) => {
          const player = group[j],
            seat = hand?.seats.find((seat) => seat.id === player?.id)
          const style = { left: x + "%", top: y + "%" }
          const position = positions[j]
          if (!player && !table.openPositions.includes(position)) return null
          if (!player && table.spectator)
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
          if (!player)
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
                (hand?.actor === player.id && !table.pause ? "current " : "") +
                (seat?.fold ? "folded " : "") +
                (player.id === table.me ? "mine" : "")
              }
              key={player.id}
              style={style}
            >
              {seat && player.id !== table.me && (
                <div className="others">
                  {seat.cards.map((card, k) => (
                    <Card key={k} id={card} />
                  ))}
                </div>
              )}
              <button className="identity" onClick={() => open("players")}>
                <Avatar player={player} />
                <div className="info">
                  <strong>
                    {table.host === player.id && <Crown />}
                    {table.standing.includes(player.id) && <Hand />}
                    <span title={player.name}>{player.id === table.me ? "You" : player.name}</span>
                  </strong>
                  <span>
                    {player.gone
                      ? "Left"
                      : player.sit && (!hand || hand.phase === "done")
                        ? "Sitting out"
                        : player.stack
                          ? money(player.stack)
                          : seat && !seat.fold && hand?.phase !== "done"
                            ? "All-in"
                            : "0"}
                  </span>
                </div>
                {hand && player.id === table.button && <b className="dealer">D</b>}
              </button>
              {hand?.actor === player.id && !table.pause ? (
                <span className="turnflag" role="status">
                  {hand.phase === "draw"
                    ? player.id === table.me
                      ? "Your draw"
                      : "To draw"
                    : player.id === table.me
                      ? "Your turn"
                      : "To act"}
                  {!!hand.until && <Countdown end={hand.until} offset={offset} />}
                </span>
              ) : seat && hand?.phase !== "done" && seat.label ? (
                <span className="tag">{seat.label}</span>
              ) : null}
            </div>
          )
        })}
        {animate === hand?.num &&
          group.map((player, j) =>
            !player || !hand.seats.find((seat) => seat.id === player.id)?.prize ? null : (
              <span
                key={player.id}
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
