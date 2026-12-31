import { type State } from "../../lib/engine.ts"
import { bombHand, games, money } from "../../lib/shared.ts"
import { IdleWarning } from "../IdleWarning.tsx"
import { Personal } from "../Personal.tsx"
import { Actions } from "./Actions.tsx"
import { Countdown, Felt } from "./Felt.tsx"
import { Logo } from "./Identity.tsx"
import { EquityBoundary, Odds, Runouts } from "./Odds.tsx"
import { Tools } from "./Tools.tsx"
import { type SendFn, type Panel } from "./types.ts"
import {
  Link2,
  UsersRound,
  ChartNoAxesColumn,
  History,
  SlidersHorizontal,
  CircleHelp,
  LogOut,
  Timer,
  Pause,
  Bomb,
  CircleStop,
  Eye,
  Play,
  UserRound,
  Pencil,
  Coins,
} from "lucide-react"
import { Component, type ReactNode } from "react"

export function Table({
  s,
  send,
  open,
  busy,
  offset,
  watchName,
}: {
  s: State
  send: SendFn
  open: (p: Panel) => void
  busy: boolean
  offset: number
  watchName: string
}) {
  const host = s.me === s.host,
    me = s.players.find((p) => p.id === s.me)!,
    h = s.hand
  const live = h && h.phase !== "done",
    opts = live ? h.opts : s.next
  const onDeck = bombHand(s.next, s.completed)
  return (
    <main className="table" data-felt={s.felt} data-deck={s.deckStyle}>
      <header>
        <div className="row">
          <Logo />
          <button className="roomCode" title="Invite players" onClick={() => open("invite")}>
            Invite
            <Link2 />
          </button>
        </div>
        <nav>
          <a className="modeLink" href="/blackjack" target="_blank" rel="noopener">
            Blackjack
          </a>
          <Tools s={s} open={open} />
          <button onClick={() => open("players")}>
            <UsersRound />
            Players <b>{s.players.filter((p) => !p.gone).length}</b>
          </button>
          {!s.spectator && (
            <>
              <button onClick={() => open("stats")}>
                <ChartNoAxesColumn />
                Stats
              </button>
              <button onClick={() => open("log")}>
                <History />
                History
              </button>
            </>
          )}
          {host && (
            <button onClick={() => open("settings")}>
              <SlidersHorizontal />
              Settings
            </button>
          )}
          <button title="How to play" className="icon" onClick={() => open("help")}>
            <CircleHelp />
          </button>
          <button
            title={s.spectator ? "Stop watching" : "Leave table"}
            className="icon"
            onClick={() => open("leave")}
          >
            <LogOut />
          </button>
        </nav>
      </header>
      <div className="strip row apart">
        <div className="row">
          <b>{opts.game === games[0] ? "NL Hold’em" : opts.game}</b>
          <span>
            {money(opts.sb)} / {money(opts.bb)}
          </span>
          <small>{h ? "Hand #" + h.num : "Play chips only"}</small>
          {!!s.next.timer && (
            <small>
              <Timer />
              {s.next.timer}s
            </small>
          )}
        </div>
        <div className="row">
          {live && (
            <small>
              Next · {s.next.game} · {money(s.next.sb)} / {money(s.next.bb)}
            </small>
          )}
          {host ? (
            <>
              {h && !s.pause && (
                <button onClick={() => send({ type: "pause", num: s.num })}>
                  <Pause />
                  Pause
                </button>
              )}
              <button
                className={onDeck ? "on" : ""}
                onClick={() =>
                  send({
                    type: "config",
                    num: s.num,
                    config: {
                      ...s.next,
                      bomb: !onDeck,
                      bombEvery: onDeck && !s.next.bomb ? 0 : s.next.bombEvery,
                    },
                  })
                }
              >
                <Bomb />
                {onDeck ? "Bomb next · " + money(s.next.ante) : "Bomb next"}
              </button>
              {live && (
                <button className="negative" onClick={() => open("void")}>
                  <CircleStop />
                  End hand
                </button>
              )}
            </>
          ) : (
            onDeck && <small>Bomb next hand</small>
          )}
          {s.spectator ? (
            <span className="spectatorTag">
              <Eye />
              Spectating
            </span>
          ) : (
            <button onClick={() => send({ type: "sit" })}>
              {me.sit ? <Play /> : <Pause />}
              {live && h.seats.some((t) => t.id === s.me)
                ? me.sit
                  ? "Cancel sit out"
                  : "Sit out next hand"
                : me.sit
                  ? "Sit in"
                  : "Sit out"}
            </button>
          )}
        </div>
      </div>
      <IdleWarning
        deadline={s.idleUntil}
        now={s.now}
        busy={busy}
        keep={s.spectator ? undefined : () => void send({ type: "keep" })}
      />
      <div className="statusline">
        {!!h?.runStart.length && (
          <EquityBoundary key={h.num}>
            <Odds h={h} s={s} />
          </EquityBoundary>
        )}
        {opts.straddle && <small>Straddle</small>}
        {!!opts.forced && <small>Ante {money(opts.forced)}</small>}
        {!!opts.seven && opts.game === games[0] && <small>7–2 · {money(opts.seven)}</small>}
        {!!opts.stand && <small>Stand Up · {money(opts.stand)}</small>}
        {s.next.rabbit && (
          <small title="Unplayed cards are shown after a hand ends before the river">
            Rabbit hunt on
          </small>
        )}
        {!live && h && !s.pause && s.funded < 2 && (
          <strong>Paused · Waiting for two active players with chips</strong>
        )}
        {live && me?.sit && <small>Sitting out next hand</small>}
        {!!s.auto && (
          <small>
            Next hand <Countdown end={s.auto} offset={offset} />
          </small>
        )}
        {s.chat.length > 0 && (
          <button className="latest" onClick={() => open("chat")}>
            {s.chat.at(-1)?.name} · {s.chat.at(-1)?.text}
          </button>
        )}
      </div>
      <Felt s={s} open={open} send={send} offset={offset} busy={busy} watchName={watchName} />
      {s.spectator ? (
        <div className="console watching">
          <button className="watchName" onClick={() => open("name")} title="Edit your name">
            <UserRound />
            {watchName}
            <Pencil />
          </button>
          <div role="status">
            {s.openPositions.length ? (
              <>
                <strong>Choose an open seat to play</strong>
                <small>
                  {live
                    ? "You can sit now and play from the next hand."
                    : "You can also keep watching."}
                </small>
              </>
            ) : (
              <>
                <strong>The table is full</strong>
                <small>You can sit when a seat opens up.</small>
              </>
            )}
          </div>
          {s.pause && <small>{s.pause}</small>}
        </div>
      ) : (
        <div className="console">
          {h && <Personal h={h} me={s.me} send={send} />}
          {s.pause ? (
            <div className="row run">
              <strong>{s.pause}</strong>
              {host && (
                <>
                  <button className="primary" onClick={() => send({ type: "pause", num: s.num })}>
                    {s.pause === "Turn expired" ? "Give more time" : "Resume"}
                  </button>
                  {s.pause === "Turn expired" && h && (
                    <button onClick={() => send({ type: "timeout", seq: h.seq, num: h.num })}>
                      Check or fold
                    </button>
                  )}
                </>
              )}
            </div>
          ) : h?.phase === "run" ? (
            <Runouts h={h} host={host} send={send} />
          ) : h?.legal ? (
            <Actions key={h.num + "-" + h.seq} s={s} send={send} busy={busy} />
          ) : live ? (
            <div className="wait">
              {h.seats.some((t) => t.id === s.me)
                ? s.players.find((p) => p.id === h.actor)?.name + " to act"
                : "Waiting for the next hand"}
            </div>
          ) : host ? (
            <div className="row ready">
              <button onClick={() => open("players")}>
                <Coins />
                Set stacks
              </button>
              <button
                className="primary"
                disabled={busy || s.funded < 2}
                onClick={() => send({ type: "deal", num: s.num })}
              >
                <Play fill="currentColor" />
                {s.auto ? "Deal now" : s.num ? "Deal next hand" : "Start game"}
              </button>
            </div>
          ) : (
            <div className="wait">
              {me.sit
                ? "Sitting out"
                : !me.stack
                  ? "Waiting for the host to set your stack"
                  : "Waiting for the host to deal"}
            </div>
          )}
          {!h && host && <small>Set stacks for at least two players to start.</small>}
        </div>
      )}
    </main>
  )
}

export class TableBoundary extends Component<
  { children: ReactNode; recover: () => Promise<void> },
  { failed: boolean; retrying: boolean }
> {
  state = { failed: false, retrying: false }
  retriedAt = 0
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    if (Date.now() - this.retriedAt > 15000) {
      this.retriedAt = Date.now()
      void this.retry()
    }
  }
  retry = async () => {
    this.setState({ retrying: true })
    try {
      await this.props.recover()
      this.setState({ failed: false })
    } catch {
    } finally {
      this.setState({ retrying: false })
    }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="table">
        <div className="stage">
          <div className="vertical">
            <h2>
              {this.state.retrying
                ? "Reconnecting to your seat…"
                : "The table couldn’t display this hand."}
            </h2>
            <p>Your seat is saved. Reconnecting won’t repeat your last action.</p>
            <button className="primary" disabled={this.state.retrying} onClick={this.retry}>
              Reconnect
            </button>
            <button onClick={() => location.reload()}>Reload table</button>
          </div>
        </div>
      </main>
    )
  }
}
