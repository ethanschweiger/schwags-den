import { planHand, upcoming } from "../../lib/schedule.ts"
import { type State } from "../../lib/engine.ts"
import { bombHand, drawGame, games, money } from "../../lib/shared.ts"
import { IdleWarning } from "../IdleWarning.tsx"
import { Personal } from "../Personal.tsx"
import { PreActions } from "./PreActions.tsx"
import { useQueuedAction } from "./useQueuedAction.ts"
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
  table,
  send,
  open,
  busy,
  online,
  notify,
  offset,
  watchName,
}: {
  table: State
  send: SendFn
  open: (panel: Panel) => void
  busy: boolean
  online: boolean
  notify: (message: string) => void
  offset: number
  watchName: string
}) {
  const host = table.me === table.host,
    me = table.players.find((player) => player.id === table.me)!,
    hand = table.hand
  const cursor = upcoming(table)
  const next = planHand(table.next, cursor)
  const scheduled = bombHand({ ...table.next, bomb: false, skipBomb: false }, cursor.completed)
  const live = hand && hand.phase !== "done",
    opts = live ? hand.opts : { ...table.next, game: next.game }
  const queue = useQueuedAction(table, online, busy, send, notify)
  const drawing =
    hand?.phase === "draw" &&
    !table.pause &&
    (hand.actor === table.me || (online && hand.waiting?.type === "draw"))
  const onDeck = next.bomb
  return (
    <main className="table" data-felt={table.felt} data-deck={table.deckStyle}>
      <header>
        <div className="row">
          <a href="/" className="homeLink" aria-label="Back to tables">
            <Logo />
          </a>
          <button className="roomCode" title="Invite players" onClick={() => open("invite")}>
            {table.code}
            <Link2 />
          </button>
        </div>
        <nav>
          <a className="modeLink" href="/blackjack" target="_blank" rel="noopener">
            Blackjack
          </a>
          <Tools table={table} open={open} />
          <button onClick={() => open("players")}>
            <UsersRound />
            Players <b>{table.players.filter((player) => !player.gone).length}</b>
          </button>
          {!table.spectator && (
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
            title={table.spectator ? "Stop watching" : "Leave table"}
            className="icon"
            onClick={() => open("leave")}
          >
            <LogOut />
          </button>
        </nav>
      </header>
      <div className="strip row apart">
        <div className="row">
          <b>
            {opts.game === games[0]
              ? "NL Hold’em"
              : drawGame(opts.game)
                ? "PL " + opts.game
                : opts.game}
          </b>
          <span>
            {(live ? hand.bomb : onDeck)
              ? "Bomb · " + money(opts.ante) + " each"
              : money(opts.sb) + " / " + money(opts.bb)}
          </span>
          <small>{hand ? "Hand #" + hand.num : "Play chips only"}</small>
          {!!table.next.timer && (
            <small>
              <Timer />
              {table.next.timer}s
            </small>
          )}
        </div>
        <div className="row">
          {live && (
            <small>
              Next · {next.game} ·{" "}
              {onDeck
                ? next.double
                  ? "Double bomb"
                  : "Bomb pot"
                : money(table.next.sb) + " / " + money(table.next.bb)}
            </small>
          )}
          {host ? (
            <>
              {hand && !table.pause && (
                <button onClick={() => send({ type: "pause", num: table.num })}>
                  <Pause />
                  Pause
                </button>
              )}
              <button
                title={
                  onDeck
                    ? "Skip this bomb pot without changing the schedule"
                    : "Make just the next hand a bomb pot"
                }
                className={onDeck ? "on" : ""}
                onClick={() =>
                  send({
                    type: "config",
                    num: table.num,
                    config: {
                      ...table.next,
                      bomb: !onDeck && !scheduled,
                      skipBomb: onDeck && scheduled,
                    },
                  })
                }
              >
                <Bomb />
                {onDeck
                  ? "Skip bomb · " + money(table.next.ante)
                  : table.next.skipBomb
                    ? "Restore bomb"
                    : "Bomb next"}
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
          {table.spectator ? (
            <span className="spectatorTag">
              <Eye />
              Spectating
            </span>
          ) : (
            <button onClick={() => send({ type: "sit" })}>
              {me.sit ? <Play /> : <Pause />}
              {live && hand.seats.some((seat) => seat.id === table.me)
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
        deadline={table.idleUntil}
        now={table.now}
        busy={busy}
        keep={table.spectator ? undefined : () => void send({ type: "keep" })}
      />
      <div className="statusline">
        {!!hand?.runStart.length && (
          <EquityBoundary key={hand.num}>
            <Odds hand={hand} table={table} />
          </EquityBoundary>
        )}
        {opts.straddle && !(live ? hand.bomb : onDeck) && <small>Straddle</small>}
        {!!opts.forced && <small>Ante {money(opts.forced)}</small>}
        {!!opts.seven && opts.game === games[0] && <small>7–2 · {money(opts.seven)}</small>}
        {!!opts.stand && <small>Stand Up · {money(opts.stand)}</small>}
        {!drawGame(opts.game) && table.next.rabbit && (
          <small title="Unplayed cards are shown after a hand ends before the river">
            Rabbit hunt on
          </small>
        )}
        {!live && hand && !table.pause && table.funded < 2 && (
          <strong>Paused · Waiting for two active players with chips</strong>
        )}
        {live && me?.sit && <small>Sitting out next hand</small>}
        {!!table.auto && (
          <small>
            Next hand <Countdown end={table.auto} offset={offset} />
          </small>
        )}
        {table.chat.length > 0 && (
          <button className="latest" onClick={() => open("chat")}>
            {table.chat.at(-1)?.name} · {table.chat.at(-1)?.text}
          </button>
        )}
      </div>
      <Felt
        table={table}
        open={open}
        send={send}
        offset={offset}
        busy={busy}
        watchName={watchName}
      />
      {table.spectator ? (
        <div className="console watching">
          <button className="watchName" onClick={() => open("name")} title="Edit your name">
            <UserRound />
            {watchName}
            <Pencil />
          </button>
          <div role="status">
            {table.openPositions.length ? (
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
          {table.pause && <small>{table.pause}</small>}
        </div>
      ) : (
        <div className="console">
          {hand && (
            <Personal
              hand={hand}
              me={table.me}
              send={send}
              drawing={drawing}
              queue={queue}
              busy={busy || !online}
            />
          )}
          {table.pause ? (
            <div className="row run">
              <strong>{table.pause}</strong>
              {host && (
                <>
                  <button
                    className="primary"
                    onClick={() => send({ type: "pause", num: table.num })}
                  >
                    {table.pause === "Turn expired" ? "Give more time" : "Resume"}
                  </button>
                  {table.pause === "Turn expired" && hand && (
                    <button onClick={() => send({ type: "timeout", seq: hand.seq, num: hand.num })}>
                      {hand.phase === "draw" ? "Stand pat" : "Check or fold"}
                    </button>
                  )}
                </>
              )}
            </div>
          ) : drawing ? null : hand?.phase === "run" ? (
            <Runouts hand={hand} host={host} send={send} />
          ) : online && (hand?.waiting?.type === "play" || queue.ready) ? (
            <PreActions table={table} queue={queue} />
          ) : hand?.legal ? (
            <Actions key={hand.num + "-" + hand.seq} table={table} send={send} busy={busy} />
          ) : live ? (
            <div className="wait">
              {hand.seats.some((seat) => seat.id === table.me)
                ? table.players.find((player) => player.id === hand.actor)?.name +
                  (hand.phase === "draw" ? " to draw" : " to act")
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
                disabled={busy || table.funded < 2}
                onClick={() => send({ type: "deal", num: table.num })}
              >
                <Play fill="currentColor" />
                {table.auto ? "Deal now" : table.num ? "Deal next hand" : "Start game"}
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
          {!hand && host && <small>Set stacks for at least two players to start.</small>}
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
