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
import { blackjackCode, roomPath } from "../../lib/rooms.ts"
const code = new URLSearchParams(location.search).get("room")?.toUpperCase()
const inviteURL = location.origin + (code && blackjackCode(code) ? roomPath(code) : "/blackjack")
const storageKey = code ? "bj-seat-" + code : "bj-seat"
function unavailable() {
  sessionStorage.setItem("room-notice", "This blackjack table is unavailable.")
  location.replace("/")
}

function Cards({ cards }: { cards: number[] }) {
  return (
    <div className="bjCards">
      {cards.map((card, i) => (
        <Card id={card} key={i} />
      ))}
      <b>
        {total(cards.filter((card) => card >= 0))}
        {cards.includes(-1) ? " + ?" : ""}
      </b>
    </div>
  )
}
function signed(amount: number) {
  return (amount > 0 ? "+" : "") + money(amount)
}
export default function Blackjack() {
  const [table, show] = useState<BJView | null>(null),
    [name, rename] = useState(""),
    [bet, wager] = useState("5"),
    [busy, lock] = useState(false),
    [msg, note] = useState(""),
    [edit, manage] = useState(false)
  const key = useRef(""),
    pending = useRef(false),
    timer = useRef(0)
  function toast(message: string) {
    note(message)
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
        rev: table?.rev,
        name,
        ...extra,
      })
      if (socket.current !== client) return
      apply(data)
      manage(false)
      if (type === "dealer" || type === "player") localStorage.setItem("bj-name", name)
    } catch (error) {
      if (socket.current === client) toast((error as Error).message)
    } finally {
      pending.current = false
      if (socket.current === client) lock(false)
    }
  }
  useEffect(() => {
    if (code !== undefined && !blackjackCode(code)) {
      unavailable()
      return
    }
    key.current =
      localStorage.getItem(storageKey) ||
      crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "")
    localStorage.setItem(storageKey, key.current)
    rename(localStorage.getItem("bj-name") || localStorage.getItem("rc-name") || "")
    const client = gameSocket<BJView>(
      "/api/blackjack",
      {
        async subscribe(request) {
          try {
            apply(await request<BJView>({ key: key.current, type: "sync" }))
          } catch (error) {
            if (code && error instanceof GameError) unavailable()
            else throw error
          }
        },
        status: setOnline,
        receive(message) {
          if (message.event === "state") apply(message.body)
          if (message.event === "reset") unavailable()
        },
      },
      code,
    )
    socket.current = client
    let syncing = false
    const heartbeat = window.setInterval(async () => {
      if (!current.current?.me || !client.ready || syncing) return
      syncing = true
      try {
        const data = await client.request<BJView>({ key: key.current, type: "sync" })
        if (socket.current === client) apply(data)
      } catch (error) {
        if (error instanceof GameError && socket.current === client) client.reconnect()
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
  const dealer = !!table?.me && table.me === table.dealer?.id
  const me = table?.seats.find((player) => player.id === table.me)
  const turn = table?.seats.find((player) => player.id === table.turn)
  const activeHand = me && table && table.turn === me.id ? me.hands[table.index] : null
  const between = table?.phase === "bets" || table?.phase === "result"
  const phase =
    table?.phase === "bets"
      ? "Place your bets"
      : table?.phase === "players"
        ? turn?.id === table.me
          ? "Your turn"
          : turn?.name + " to act"
        : table?.phase === "dealer"
          ? "Dealer draws"
          : "Round complete"
  const betAmount = cents(bet)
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
                await navigator.clipboard.writeText(inviteURL)
                toast("Blackjack link copied")
              } catch {
                toast(inviteURL)
              }
            }}
          >
            <Copy /> Invite
          </button>
          {table?.me && (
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
          <h1>Blackjack {code}</h1>
          <small>Play chips only · Round {table?.round || 0}</small>
        </div>
        {!table ? (
          <p>Connecting…</p>
        ) : (
          <>
            {!!(table.dealer || table.seats.length) && (
              <IdleWarning
                deadline={table.idleUntil}
                now={table.now}
                busy={busy}
                keep={table.me ? () => void send("keep") : undefined}
              />
            )}
            <div className="bjFelt">
              <div className="bjHouse">
                <strong>
                  <Spade fill="currentColor" />{" "}
                  {table.dealer ? table.dealer.name + (dealer ? " (you)" : "") : "Dealer seat open"}
                </strong>
                {table.house.length ? (
                  <Cards cards={table.house} />
                ) : (
                  <div className="bjCards">
                    <Card id={-1} />
                    <Card id={-1} />
                  </div>
                )}
                {table.phase === "result" && <span>Dealer net {signed(table.houseNet)}</span>}
              </div>
              <div className="bjRules">
                <h2>{!table.dealer ? "Waiting for a dealer" : phase}</h2>
                <div>Blackjack pays 3:2 &nbsp; · &nbsp; Dealer stands on all 17s</div>
              </div>
              <div className="bjPlayers">
                {table.seats.map((player) => (
                  <section
                    className={"bjSeat " + (player.id === table.turn ? "acting" : "")}
                    key={player.id}
                  >
                    <div className="row apart">
                      <b>
                        {player.name}
                        {table.me === player.id ? " · You" : ""}
                      </b>
                      <span>{money(player.chips)}</span>
                    </div>
                    {player.hands.length ? (
                      player.hands.map((hand, i) => (
                        <div
                          key={i}
                          className={
                            player.id === table.turn && table.index === i
                              ? "bjHand active"
                              : "bjHand"
                          }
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
                        {player.bet
                          ? "Bet " + money(player.bet)
                          : player.away
                            ? "Away"
                            : table.phase === "bets"
                              ? "No bet yet"
                              : "Next round"}
                      </small>
                    )}
                    {edit && dealer && between && (
                      <form
                        className="row"
                        onSubmit={(event) => {
                          event.preventDefault()
                          send("stack", {
                            id: player.id,
                            amount: cents(String(new FormData(event.currentTarget).get("amount"))),
                          })
                        }}
                      >
                        <input
                          name="amount"
                          aria-label={player.name + " stack"}
                          type="number"
                          className="little"
                          step=".01"
                          min="0"
                          defaultValue={value(player.chips)}
                          required
                        />
                        <button>Set</button>
                      </form>
                    )}
                  </section>
                ))}
                {!table.seats.length && <span className="bjEmpty">Six player seats open</span>}
              </div>
            </div>
            <div className="bjPanel">
              {!table.me ? (
                <>
                  <label>
                    Your name
                    <input
                      value={name}
                      maxLength={18}
                      onChange={(event) => rename(event.target.value)}
                      placeholder="Nickname"
                    />
                  </label>
                  <button
                    disabled={busy || !name.trim() || !!table.dealer}
                    onClick={() => send("dealer")}
                  >
                    {table.dealer ? "Dealer seated" : "Take dealer seat"}
                  </button>
                  <button
                    className="primary"
                    disabled={busy || !name.trim() || table.seats.length >= 6}
                    onClick={() => send("player")}
                  >
                    Join as player · {table.seats.length}/6
                  </button>
                </>
              ) : dealer ? (
                <>
                  {between && (
                    <button onClick={() => manage(!edit)}>
                      <Settings2 /> {edit ? "Done" : "Player stacks"}
                    </button>
                  )}
                  {table.phase === "bets" ? (
                    <button
                      className="primary"
                      disabled={busy || !table.seats.some((player) => player.bet)}
                      onClick={() => send("deal")}
                    >
                      Deal to {table.seats.filter((player) => player.bet).length} players
                    </button>
                  ) : table.phase === "result" ? (
                    <button disabled={busy} className="primary" onClick={() => send("next")}>
                      Open betting
                    </button>
                  ) : table.phase === "dealer" ? (
                    <button className="primary" disabled={busy} onClick={() => send("draw")}>
                      Draw dealer card
                    </button>
                  ) : turn?.away ? (
                    <button onClick={() => send("skip")}>Stand for absent player</button>
                  ) : (
                    <strong>{phase}</strong>
                  )}
                </>
              ) : me && table.phase === "bets" ? (
                <>
                  <label>
                    Bet amount
                    <input
                      type="number"
                      min=".02"
                      step=".02"
                      value={bet}
                      onChange={(event) => wager(event.target.value)}
                    />
                  </label>
                  {[1, 5, 10, 25].map((x) => (
                    <button className="bjChip" key={x} onClick={() => wager(String(x))}>
                      {x}
                    </button>
                  ))}
                  <button
                    className="primary"
                    disabled={busy || betAmount <= 0 || betAmount > me.chips || betAmount % 2 !== 0}
                    onClick={() => send("bet", { amount: betAmount })}
                  >
                    {me.bet ? "Update bet" : "Place bet"}
                  </button>
                  {!!me.bet && (
                    <button onClick={() => send("bet", { amount: 0 })}>Clear bet</button>
                  )}
                </>
              ) : activeHand && me ? (
                <>
                  <button className="primary" disabled={busy} onClick={() => send("hit")}>
                    Hit
                  </button>
                  <button disabled={busy} onClick={() => send("stand")}>
                    Stand
                  </button>
                  <button
                    disabled={busy || activeHand.cards.length !== 2 || me.chips < activeHand.bet}
                    onClick={() => send("double")}
                  >
                    Double
                  </button>
                  <button
                    disabled={
                      busy ||
                      activeHand.split ||
                      me.chips < activeHand.bet ||
                      activeHand.cards.length !== 2 ||
                      pip(activeHand.cards[0]) !== pip(activeHand.cards[1])
                    }
                    onClick={() => send("split")}
                  >
                    Split
                  </button>
                </>
              ) : (
                <strong>
                  {table.phase === "result" ? "Waiting for the dealer to open betting" : phase}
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
