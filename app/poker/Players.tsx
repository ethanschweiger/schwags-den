import { type State } from "../../lib/engine.ts"
import { cents, money, value } from "../../lib/shared.ts"
import { Avatar } from "./Identity.tsx"
import { type SendFn } from "./types.ts"
import { Settings2, Download } from "lucide-react"
import { useState } from "react"

export function Players({ table, submit, send }: { table: State; submit: SendFn; send: SendFn }) {
  const [draft, write] = useState<Record<string, string>>({}),
    [kick, setKick] = useState("")
  const host = table.host === table.me
  return (
    <form
      className="vertical"
      onSubmit={(event) => {
        event.preventDefault()
        submit({
          type: "stacks",
          num: table.num,
          stacks: Object.fromEntries(
            table.players
              .filter(
                (player) => !player.gone && (player.id in draft || (!table.num && !player.stack)),
              )
              .map((player) => [player.id, cents(draft[player.id] ?? "100")]),
          ),
        })
      }}
    >
      <p>
        {host
          ? "Confirm starting stacks for each player. Use 0 to sit out. Live edits set the exact balance after payouts."
          : "The host manages play chips between hands."}
      </p>
      {table.players
        .filter((player) => !player.gone)
        .map((player) => {
          const locked =
            table.hand &&
            table.hand.phase !== "done" &&
            table.hand.seats.some((seat) => seat.id === player.id)
          return (
            <div key={player.id}>
              <div className="row playerRow">
                <Avatar player={player} />
                <div className="fill">
                  <strong>{player.name}</strong>
                  <small>
                    Seat {player.position + 1} ·{" "}
                    {player.kicking
                      ? "Leaving"
                      : player.sit
                        ? locked
                          ? "Out next hand"
                          : "Sitting out"
                        : player.id === table.host
                          ? "Host"
                          : player.id === table.me
                            ? "You"
                            : "Player"}
                  </small>
                  {host && locked && (
                    <small>
                      {player.queued !== null
                        ? "Queued · " + money(player.queued)
                        : "In play · " + money(player.stack)}
                    </small>
                  )}
                </div>
                {host ? (
                  <input
                    className="little"
                    type="number"
                    aria-label={player.name + " stack"}
                    min={0}
                    step={0.01}
                    max="100000000"
                    value={
                      draft[player.id] ??
                      (player.queued !== null
                        ? value(player.queued)
                        : !table.num && !player.stack
                          ? "100"
                          : value(player.stack))
                    }
                    placeholder="0"
                    onChange={(event) => write({ ...draft, [player.id]: event.target.value })}
                  />
                ) : (
                  <b>{money(player.stack)}</b>
                )}
                {host && player.id !== table.me ? (
                  <button
                    type="button"
                    title={"Manage " + player.name}
                    className="icon"
                    onClick={() => setKick(kick === player.id ? "" : player.id)}
                  >
                    <Settings2 />
                  </button>
                ) : (
                  host && <span style={{ width: 36 }} />
                )}
              </div>
              {kick === player.id && (
                <div className="row subaction">
                  {locked && (
                    <button type="button" onClick={() => send({ type: "kick", id: player.id })}>
                      {player.kicking ? "Keep seated" : "Remove after hand"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="danger"
                    onClick={async () => {
                      if (await send({ type: "kick", id: player.id, kind: "now" })) {
                        const next = { ...draft }
                        delete next[player.id]
                        write(next)
                        setKick("")
                      }
                    }}
                  >
                    Remove now
                  </button>
                </div>
              )}
            </div>
          )
        })}
      {host && <button className="primary">Save stacks</button>}
    </form>
  )
}

export function Stats({ table }: { table: State }) {
  const rows = table.players
    .filter((player) => player.stats)
    .map((player) => ({ ...player, ...player.stats! }))
  const ledger = table.netLedger ?? rows
  return (
    <>
      <div className="sessionNet">
        <div className="row apart">
          <strong>Net ledger</strong>
          <small>All players</small>
        </div>
        {ledger.map((player) => (
          <div className="netLine" key={player.id}>
            <span>{player.name}</span>
            <small>{player.gone ? "Left" : player.id === table.me ? "You" : ""}</small>
            <b className={player.net > 0 ? "positive" : player.net < 0 ? "negative" : ""}>
              {player.net > 0 ? "+" : ""}
              {money(player.net)}
            </b>
          </div>
        ))}
      </div>
      <small>Net includes all completed hands and side games. Stack edits are excluded.</small>
      <strong>{table.me === table.host ? "Player stats" : "Your stats"}</strong>
      <div className="statgrid">
        <small>Name</small>
        <small>Hands</small>
        <small>Won</small>
        <small>VPIP</small>
        <small>Net</small>
        {rows.map((player) => (
          <div className="statrow" key={player.id}>
            <b>{player.name}</b>
            <span>{player.hands}</span>
            <span>{player.won}</span>
            <span>
              {player.normal ? Math.round((100 * player.vol) / player.normal) + "%" : "—"}
            </span>
            <b className={player.net > 0 ? "positive" : player.net < 0 ? "negative" : ""}>
              {player.net > 0 ? "+" : ""}
              {money(player.net)}
            </b>
          </div>
        ))}
      </div>
      <p>
        Completed hands only. Won counts hands with a share of a pot. VPIP is how often a player
        chose to put chips in preflop, excluding bomb pots. Net excludes stack edits.
      </p>
      <button
        onClick={() => {
          const csv = [
            "Player,Status,Net,Hands,Won,VPIP hands,Non-bomb hands,Stack",
            ...ledger.map((player) => {
              const detail = rows.find((stats) => stats.id === player.id)
              return [
                "\u0022'" + player.name.replaceAll('"', '""') + '"',
                player.gone ? "Left" : "Seated",
                value(player.net),
                detail?.hands,
                detail?.won,
                detail?.vol,
                detail?.normal,
                detail ? value(detail.stack) : "",
              ].join(",")
            }),
          ].join("\n")
          const link = document.createElement("a")
          link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
          link.download = "SchwagsDen-" + table.code + ".csv"
          link.click()
          setTimeout(() => URL.revokeObjectURL(link.href), 3000)
        }}
      >
        <Download />
        Download summary
      </button>
    </>
  )
}
