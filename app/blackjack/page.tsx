"use client"
import { useState, useRef, useEffect } from "react"
import { IdleWarning } from "../IdleWarning"
import { GameError, gameSocket, type GameSocket } from "../../lib/socket"
import { IDLE_MINUTES } from "../../lib/idle"
import { Card } from "../Personal"
import { money, cents, value } from "../../lib/shared"
import { total, pip, type BJAction, type BJView } from "../../lib/blackjack"
import { Copy, LogOut, Spade, Settings2 } from "lucide-react"
import "./blackjack.css"

function Cards({ cards }: { cards: number[] }) {
  return (
    <div className="bjCards">
      {cards.map((c, i) => (
        <Card id={c} key={i} />
      ))}
      <b>
        {total(cards.filter((c) => c >= 0))}
        {cards.includes(-1) ? " + ?" : ""}
      </b>
    </div>
  )
}
function signed(n: number) {
  return (n > 0 ? "+" : "") + money(n)
}
export default function Blackjack() {
  const [s, show] = useState<BJView | null>(null),
    [name, rename] = useState(""),
    [bet, wager] = useState("5"),
    [busy, lock] = useState(false),
    [msg, note] = useState(""),
    [edit, manage] = useState(false)
  const key = useRef(""),
    pending = useRef(false),
    timer = useRef(0)
  function toast(t: string) {
    note(t)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => note(""), 3200)
  }
  const socket = useRef<GameSocket | null>(null),
    current = useRef<BJView | null>(null)
  const [online, setOnline] = useState(true)
  function apply(data: BJView) {
    const prev = current.current
    if (
      prev &&
      (prev.rev > data.rev || (prev.rev === data.rev && (prev.now ?? 0) > (data.now ?? 0)))
    )
      return
    current.current = data
    show(data)
    if (data.cleared) {
      manage(false)
      wager("5")
      toast("Idle table reset. Take a seat to play again.")
    }
  }
  async function send(type: string, extra: Partial<BJAction> = {}) {
    if (pending.current || !key.current) return
    const client = socket.current
    if (!client?.ready) {
      toast("Reconnecting to blackjack…")
      return
    }
    pending.current = true
    lock(true)
    try {
      const data = await client.request<BJView>({
        key: key.current,
        type,
        rev: s?.rev,
        name,
        ...extra,
      })
      if (socket.current !== client) return
      apply(data)
      manage(false)
      if (type === "dealer" || type === "player") localStorage.setItem("bj-name", name)
    } catch (e) {
      if (socket.current === client) toast((e as Error).message)
    } finally {
      pending.current = false
      if (socket.current === client) lock(false)
    }
  }
  useEffect(() => {
    key.current =
      localStorage.getItem("bj-seat") ||
      crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "")
    localStorage.setItem("bj-seat", key.current)
    rename(localStorage.getItem("bj-name") || localStorage.getItem("rc-name") || "")
    const client = gameSocket<BJView>("/api/blackjack", {
      async subscribe(request) {
        apply(await request<BJView>({ key: key.current, type: "sync" }))
      },
      status: setOnline,
      receive(message) {
        if (message.event === "state") apply(message.body)
      },
    })
    socket.current = client
    let syncing = false
    const heartbeat = window.setInterval(async () => {
      if (!current.current?.me || !client.ready || syncing) return
      syncing = true
      try {
        const data = await client.request<BJView>({ key: key.current, type: "sync" })
        if (socket.current === client) apply(data)
      } catch (e) {
        if (e instanceof GameError && socket.current === client) client.reconnect()
      } finally {
        syncing = false
      }
    }, 15000)
    return () => {
      socket.current = null
      client.close()
      clearTimeout(timer.current)
      clearInterval(heartbeat)
    }
  }, [])
  const dealer = !!s?.me && s.me === s.dealer?.id
  const me = s?.seats.find((p) => p.id === s.me)
  const turn = s?.seats.find((p) => p.id === s.turn)
  const h = me && s && s.turn === me.id ? me.hands[s.index] : null
  const between = s?.phase === "bets" || s?.phase === "result"
  const phase =
    s?.phase === "bets"
      ? "Place your bets"
      : s?.phase === "players"
        ? turn?.id === s.me
          ? "Your turn"
          : turn?.name + " to act"
        : s?.phase === "dealer"
          ? "Dealer draws"
          : "Round complete"
  const n = cents(bet)
  return (
    <main className="bj">
      <header>
        <div className="row">
          <div className="logo">
            <img src="/favicon.svg" alt="" />
            Schwags Den
          </div>
          <a href="/" className="modeLink">
            Poker
          </a>
        </div>
        <div className="row">
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.origin + "/blackjack")
                toast("Blackjack link copied")
              } catch {
                toast(location.origin + "/blackjack")
              }
            }}
          >
            <Copy /> Invite
          </button>
          {s?.me && (
            <button
              disabled={busy || (!between && (dealer || !!me?.hands.length))}
              onClick={() => send("leave")}
            >
              <LogOut /> Leave seat
            </button>
          )}
        </div>
      </header>
      <section className="bjMain">
        <div className="row apart">
          <h1>Blackjack</h1>
          <small>Play chips only · Round {s?.round || 0}</small>
        </div>
        {!s ? (
          <p>Connecting…</p>
        ) : (
          <>
            {!!(s.dealer || s.seats.length) && (
              <IdleWarning
                deadline={s.idleUntil}
                now={s.now}
                busy={busy}
                keep={s.me ? () => void send("keep") : undefined}
              />
            )}
            <div className="bjFelt">
              <div className="bjHouse">
                <strong>
                  <Spade fill="currentColor" />{" "}
                  {s.dealer ? s.dealer.name + (dealer ? " (you)" : "") : "Dealer seat open"}
                </strong>
                {s.house.length ? (
                  <Cards cards={s.house} />
                ) : (
                  <div className="bjCards">
                    <Card id={-1} />
                    <Card id={-1} />
                  </div>
                )}
                {s.phase === "result" && <span>Dealer net {signed(s.houseNet)}</span>}
              </div>
              <div className="bjRules">
                <h2>{!s.dealer ? "Waiting for a dealer" : phase}</h2>
                <div>Blackjack pays 3:2 &nbsp; · &nbsp; Dealer stands on all 17s</div>
              </div>
              <div className="bjPlayers">
                {s.seats.map((p) => (
                  <section className={"bjSeat " + (p.id === s.turn ? "acting" : "")} key={p.id}>
                    <div className="row apart">
                      <b>
                        {p.name}
                        {s.me === p.id ? " · You" : ""}
                      </b>
                      <span>{money(p.chips)}</span>
                    </div>
                    {p.hands.length ? (
                      p.hands.map((hand, i) => (
                        <div
                          key={i}
                          className={p.id === s.turn && s.index === i ? "bjHand active" : "bjHand"}
                        >
                          <Cards cards={hand.cards} />
                          <span>
                            Bet {money(hand.bet)}{" "}
                            {hand.result && (
                              <b className={hand.net < 0 ? "negative" : "positive"}>
                                {" "}
                                · {hand.result} {signed(hand.net)}
                              </b>
                            )}
                          </span>
                        </div>
                      ))
                    ) : (
                      <small>
                        {p.bet
                          ? "Bet " + money(p.bet)
                          : p.away
                            ? "Away"
                            : s.phase === "bets"
                              ? "No bet yet"
                              : "Next round"}
                      </small>
                    )}
                    {edit && dealer && between && (
                      <form
                        className="row"
                        onSubmit={(e) => {
                          e.preventDefault()
                          send("stack", {
                            id: p.id,
                            amount: cents(String(new FormData(e.currentTarget).get("amount"))),
                          })
                        }}
                      >
                        <input
                          name="amount"
                          aria-label={p.name + " stack"}
                          type="number"
                          className="little"
                          step=".01"
                          min="0"
                          defaultValue={value(p.chips)}
                          required
                        />
                        <button>Set</button>
                      </form>
                    )}
                  </section>
                ))}
                {!s.seats.length && <span className="bjEmpty">Six player seats open</span>}
              </div>
            </div>
            <div className="bjPanel">
              {!s.me ? (
                <>
                  <label>
                    Your name
                    <input
                      value={name}
                      maxLength={18}
                      onChange={(e) => rename(e.target.value)}
                      placeholder="Nickname"
                    />
                  </label>
                  <button
                    disabled={busy || !name.trim() || !!s.dealer}
                    onClick={() => send("dealer")}
                  >
                    {s.dealer ? "Dealer seated" : "Take dealer seat"}
                  </button>
                  <button
                    className="primary"
                    disabled={busy || !name.trim() || s.seats.length >= 6}
                    onClick={() => send("player")}
                  >
                    Join as player · {s.seats.length}/6
                  </button>
                </>
              ) : dealer ? (
                <>
                  {between && (
                    <button onClick={() => manage(!edit)}>
                      <Settings2 /> {edit ? "Done" : "Player stacks"}
                    </button>
                  )}
                  {s.phase === "bets" ? (
                    <button
                      className="primary"
                      disabled={busy || !s.seats.some((p) => p.bet)}
                      onClick={() => send("deal")}
                    >
                      Deal to {s.seats.filter((p) => p.bet).length} players
                    </button>
                  ) : s.phase === "result" ? (
                    <button disabled={busy} className="primary" onClick={() => send("next")}>
                      Open betting
                    </button>
                  ) : s.phase === "dealer" ? (
                    <button className="primary" disabled={busy} onClick={() => send("draw")}>
                      Draw dealer card
                    </button>
                  ) : turn?.away ? (
                    <button onClick={() => send("skip")}>Stand for absent player</button>
                  ) : (
                    <strong>{phase}</strong>
                  )}
                </>
              ) : me && s.phase === "bets" ? (
                <>
                  <label>
                    Bet amount
                    <input
                      type="number"
                      min=".02"
                      step=".02"
                      value={bet}
                      onChange={(e) => wager(e.target.value)}
                    />
                  </label>
                  {[1, 5, 10, 25].map((x) => (
                    <button className="bjChip" key={x} onClick={() => wager(String(x))}>
                      {x}
                    </button>
                  ))}
                  <button
                    className="primary"
                    disabled={busy || n <= 0 || n > me.chips || n % 2 !== 0}
                    onClick={() => send("bet", { amount: n })}
                  >
                    {me.bet ? "Update bet" : "Place bet"}
                  </button>
                  {!!me.bet && (
                    <button onClick={() => send("bet", { amount: 0 })}>Clear bet</button>
                  )}
                </>
              ) : h && me ? (
                <>
                  <button className="primary" disabled={busy} onClick={() => send("hit")}>
                    Hit
                  </button>
                  <button disabled={busy} onClick={() => send("stand")}>
                    Stand
                  </button>
                  <button
                    disabled={busy || h.cards.length !== 2 || me.chips < h.bet}
                    onClick={() => send("double")}
                  >
                    Double
                  </button>
                  <button
                    disabled={
                      busy ||
                      h.split ||
                      me.chips < h.bet ||
                      h.cards.length !== 2 ||
                      pip(h.cards[0]) !== pip(h.cards[1])
                    }
                    onClick={() => send("split")}
                  >
                    Split
                  </button>
                </>
              ) : (
                <strong>
                  {s.phase === "result" ? "Waiting for the dealer to open betting" : phase}
                </strong>
              )}
            </div>
            <p className="bjNotes">
              Six decks · One split per player · Split aces get one card each · Bets in 0.02
              increments · Independent of poker · Resets after {IDLE_MINUTES} idle minutes
            </p>
          </>
        )}
      </section>
      {(msg || !online) && (
        <div className="notice" role="status">
          {msg || "Reconnecting to blackjack…"}
        </div>
      )}
    </main>
  )
}
