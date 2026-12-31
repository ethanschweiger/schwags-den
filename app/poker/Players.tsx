import { type State } from "../../lib/engine.ts"
import { cents, money, value } from "../../lib/shared.ts"
import { Avatar } from "./Identity.tsx"
import { type SendFn } from "./types.ts"
import { Settings2, Download } from "lucide-react"
import { useState } from "react"

export function Players({ s, submit, send }: { s: State; submit: SendFn; send: SendFn }) {
  const [draft, write] = useState<Record<string, string>>({}),
    [kick, setKick] = useState("")
  const host = s.host === s.me
  return (
    <form
      className="vertical"
      onSubmit={(e) => {
        e.preventDefault()
        submit({
          type: "stacks",
          num: s.num,
          stacks: Object.fromEntries(
            s.players
              .filter((p) => !p.gone && (p.id in draft || (!s.num && !p.stack)))
              .map((p) => [p.id, cents(draft[p.id] ?? "100")]),
          ),
        })
      }}
    >
      <p>
        {host
          ? "Confirm starting stacks for each player. Use 0 to sit out. Live edits set the exact balance after payouts."
          : "The host manages play chips between hands."}
      </p>
      {s.players
        .filter((p) => !p.gone)
        .map((p) => {
          const locked =
            s.hand && s.hand.phase !== "done" && s.hand.seats.some((t) => t.id === p.id)
          return (
            <div key={p.id}>
              <div className="row playerRow">
                <Avatar p={p} />
                <div className="fill">
                  <strong>{p.name}</strong>
                  <small>
                    Seat {p.position + 1} ·{" "}
                    {p.kicking
                      ? "Leaving"
                      : p.sit
                        ? locked
                          ? "Out next hand"
                          : "Sitting out"
                        : p.id === s.host
                          ? "Host"
                          : p.id === s.me
                            ? "You"
                            : "Player"}
                  </small>
                  {host && locked && (
                    <small>
                      {p.queued !== null
                        ? "Queued · " + money(p.queued)
                        : "In play · " + money(p.stack)}
                    </small>
                  )}
                </div>
                {host ? (
                  <input
                    className="little"
                    type="number"
                    aria-label={p.name + " stack"}
                    min={0}
                    step={0.01}
                    max="100000000"
                    value={
                      draft[p.id] ??
                      (p.queued !== null
                        ? value(p.queued)
                        : !s.num && !p.stack
                          ? "100"
                          : value(p.stack))
                    }
                    placeholder="0"
                    onChange={(e) => write({ ...draft, [p.id]: e.target.value })}
                  />
                ) : (
                  <b>{money(p.stack)}</b>
                )}
                {host && p.id !== s.me ? (
                  <button
                    type="button"
                    title={"Manage " + p.name}
                    className="icon"
                    onClick={() => setKick(kick === p.id ? "" : p.id)}
                  >
                    <Settings2 />
                  </button>
                ) : (
                  host && <span style={{ width: 36 }} />
                )}
              </div>
              {kick === p.id && (
                <div className="row subaction">
                  {locked && (
                    <button type="button" onClick={() => send({ type: "kick", id: p.id })}>
                      {p.kicking ? "Keep seated" : "Remove after hand"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="danger"
                    onClick={async () => {
                      if (await send({ type: "kick", id: p.id, kind: "now" })) {
                        const next = { ...draft }
                        delete next[p.id]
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

export function Stats({ s }: { s: State }) {
  const rows = s.players.filter((p) => p.stats).map((p) => ({ ...p, ...p.stats! }))
  const ledger = s.netLedger ?? rows
  return (
    <>
      <div className="sessionNet">
        <div className="row apart">
          <strong>Net ledger</strong>
          <small>All players</small>
        </div>
        {ledger.map((p) => (
          <div className="netLine" key={p.id}>
            <span>{p.name}</span>
            <small>{p.gone ? "Left" : p.id === s.me ? "You" : ""}</small>
            <b className={p.net > 0 ? "positive" : p.net < 0 ? "negative" : ""}>
              {p.net > 0 ? "+" : ""}
              {money(p.net)}
            </b>
          </div>
        ))}
      </div>
      <small>Net includes all completed hands and side games. Stack edits are excluded.</small>
      <strong>{s.me === s.host ? "Player stats" : "Your stats"}</strong>
      <div className="statgrid">
        <small>Name</small>
        <small>Hands</small>
        <small>Won</small>
        <small>VPIP</small>
        <small>Net</small>
        {rows.map((p) => (
          <div className="statrow" key={p.id}>
            <b>{p.name}</b>
            <span>{p.hands}</span>
            <span>{p.won}</span>
            <span>{p.normal ? Math.round((100 * p.vol) / p.normal) + "%" : "—"}</span>
            <b className={p.net > 0 ? "positive" : p.net < 0 ? "negative" : ""}>
              {p.net > 0 ? "+" : ""}
              {money(p.net)}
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
            ...ledger.map((p) => {
              const detail = rows.find((v) => v.id === p.id)
              return [
                "\u0022'" + p.name.replaceAll('"', '""') + '"',
                p.gone ? "Left" : "Seated",
                value(p.net),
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
          link.download = "SchwagsDen-" + s.code + ".csv"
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
