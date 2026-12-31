"use client"
import oddsWorkerURL from "../lib/odds-worker.ts?worker&url"
import { Component } from "react"
import { IdleWarning } from "./IdleWarning"
import { GameError, gameSocket, type GameSocket, type RequestGame } from "../lib/socket"
import { IDLE_MINUTES } from "../lib/idle"
import { Card, Personal } from "./Personal"
import {
  playHits,
  rabbitDelay,
  setVolume,
  silence,
  soundVolume,
  tableSounds,
  unlock,
  type Effect,
} from "../lib/table-sound"
import { useEffect, useState, useRef, type ReactNode, type CSSProperties } from "react"
import {
  Pencil,
  CircleHelp,
  Coins,
  UserRound,
  Plus,
  UsersRound,
  ChevronDown,
  SlidersHorizontal,
  Timer,
  Bomb,
  Repeat2,
  X,
  Play,
  Pause,
  LogOut,
  Crown,
  Eye,
  History,
  ChartNoAxesColumn,
  Volume2,
  VolumeX,
  Settings2,
  Minus,
  MessageCircle,
  Send,
  Download,
  Hand,
  Spade,
  Link2,
  CircleStop,
} from "lucide-react"
import {
  felts,
  decks,
  games,
  defaultConfig,
  money,
  cents,
  value,
  capacity,
  bombHand,
  roundNames,
  type Config,
  type Game,
} from "../lib/shared"
import type { State, Command } from "../lib/engine"
type Player = State["players"][number]
type H = NonNullable<State["hand"]>
type SendFn = (data: Partial<Command>) => Promise<boolean>
type Panel =
  | ""
  | "sounds"
  | "help"
  | "settings"
  | "players"
  | "stats"
  | "log"
  | "invite"
  | "leave"
  | "void"
  | "chat"
  | "profile"
  | "name"
const title = {
  sounds: "Table sounds",
  name: "Your table name",
  help: "How to play",
  settings: "Table settings",
  players: "Players & stacks",
  stats: "Session stats",
  log: "Table history",
  invite: "Invite friends",
  leave: "Leave table",
  void: "Void this hand?",
  chat: "Table chat",
  profile: "Pick an avatar",
}
function Logo() {
  return (
    <div className="logo">
      <img width="33" height="33" src="/favicon.svg" alt="" />
      Schwags Den
    </div>
  )
}
function Modal({
  name,
  close,
  children,
}: {
  name: Exclude<Panel, "">
  close: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label={title[name]}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className={"modal " + name}>
        <div className="row apart">
          <h2>{title[name]}</h2>
          <button type="button" className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function Help() {
  return (
    <div className="helpText">
      <strong>Start a private game</strong>
      <p>
        Host a table, share the site link, then set each player’s stack in Players. At least two
        players need chips. All chips are for play only.
      </p>
      <strong>Take a seat</strong>
      <p>
        Guests watch first. Choose an open seat on the table to play. If a hand is underway, you’ll
        join the next deal after the host sets your stack.
      </p>
      <strong>Idle tables</strong>
      <p>
        After {IDLE_MINUTES} minutes without player or host actions, the game and its history are
        cleared. Watching or leaving a tab open won’t keep a table active. During a break, use Keep
        table open when the warning appears.
      </p>
      <strong>Texas Hold’em</strong>
      <p>
        Use the best five cards from your two private cards and the board. You can play the board.
        Betting is no-limit.
      </p>
      <strong>Pot-limit Omaha</strong>
      <p>
        You get four, five or six cards. Use exactly two of them and three from the board. A pot
        raise equals calling, then raising by the pot after your call.
      </p>
      <strong>Actions & privacy</strong>
      <p>
        Check to pass, call to match, or fold to give up the pot. Raises are the total for the
        round. Drag your cards to reorder them privately. Click the eye on a card to show or hide
        it. Required reveals stay visible. At a contested showdown the final aggressor shows first,
        or the first live seat after the dealer if checked through. Later beaten hands muck. All
        winners at showdown must show.
      </p>
      <strong>Bomb pots & runouts</strong>
      <p>
        Everyone posts the ante and starts on the flop. Double boards split the pot. When an all-in
        closes betting before the river, the host chooses one or two runs. Odd chips go to the first
        board, then clockwise from the button.
      </p>
      <strong>House rules</strong>
      <p>
        In 7–2, a sole Hold’em winner with seven-deuce offsuit shows both cards for a bounty from
        each dealt player. In Stand Up, win a pot outright to sit. The last standing pays everyone
        else. Payments are limited by available chips. A departing participant resets that round.
      </p>
      <strong>Hand rankings</strong>
      <p>
        Straight flush, four of a kind, full house, flush, straight, three of a kind, two pair,
        pair, high card.
      </p>
    </div>
  )
}
function Toggle({
  on,
  change,
  children,
}: {
  on: boolean
  change: (v: boolean) => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className="toggle"
      role="switch"
      aria-checked={on}
      onClick={() => change(!on)}
    >
      <span>{children}</span>
      <i />
    </button>
  )
}
function NumberBox({
  label,
  n,
  set,
  decimal = false,
  min = 1,
  max = 100,
}: {
  label: string
  n: number
  set: (n: number) => void
  decimal?: boolean
  min?: number
  max?: number
}) {
  return (
    <label>
      {label}
      <div className="input">
        {decimal && <Coins />}
        <input
          type="number"
          step={decimal ? "0.01" : "1"}
          min={decimal ? min / 100 : min}
          max={decimal ? 100000000 : max}
          required
          defaultValue={decimal ? value(n) : n}
          onChange={(e) => set(decimal ? cents(e.target.value) : Number(e.target.value))}
        />
      </div>
    </label>
  )
}
function Options({
  c,
  update,
  full = false,
}: {
  c: Config
  update: (c: Config) => void
  full?: boolean
}) {
  const [more, expand] = useState(full)
  const set = (patch: Partial<Config>) => update({ ...c, ...patch })
  return (
    <>
      <div>
        <div className="row apart label">
          Game type{" "}
          <small>
            <UsersRound />
            {capacity(c)} max
          </small>
        </div>
        <div className="games">
          {games.map((g) => (
            <button
              type="button"
              key={g}
              aria-pressed={c.game === g}
              onClick={() =>
                set({ game: g, mix: c.mix.length && !c.mix.includes(g) ? [...c.mix, g] : c.mix })
              }
            >
              {g}
            </button>
          ))}
        </div>
      </div>
      <div className="two">
        <NumberBox label="Small blind" decimal n={c.sb} set={(sb) => set({ sb })} />
        <NumberBox label="Big blind" decimal n={c.bb} set={(bb) => set({ bb })} />
      </div>
      {!full && (
        <button
          type="button"
          className="advanced"
          aria-expanded={more}
          onClick={() => expand(!more)}
        >
          <SlidersHorizontal />
          More settings
          <ChevronDown />
        </button>
      )}
      {more && (
        <div className="details">
          <Toggle on={!!c.timer} change={(v) => set({ timer: v ? 30 : 0 })}>
            <Timer />
            Turn timer
          </Toggle>
          {!!c.timer && (
            <>
              <NumberBox
                label="Seconds per turn"
                min={5}
                max={600}
                n={c.timer}
                set={(timer) => set({ timer })}
              />
              <small>Pauses for the host when time runs out.</small>
            </>
          )}
          <Toggle
            on={!!c.mix.length}
            change={(v) => set({ mix: v ? [c.game, games[c.game === games[0] ? 1 : 0]] : [] })}
          >
            <Repeat2 />
            Game rotation
          </Toggle>
          {!!c.mix.length && (
            <>
              <div className="games">
                {games.map((g) => (
                  <button
                    type="button"
                    key={g}
                    aria-pressed={c.mix.includes(g)}
                    onClick={() => {
                      if (g !== c.game)
                        set({
                          mix: c.mix.includes(g) ? c.mix.filter((x) => x !== g) : [...c.mix, g],
                        })
                    }}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <small>{c.mix.join(" → ")}</small>
              <Toggle on={c.orbit} change={(orbit) => set({ orbit })}>
                Count dealer orbits
              </Toggle>
              <NumberBox
                label={c.orbit ? "Orbits per game" : "Hands per game"}
                n={c.every}
                set={(every) => set({ every })}
              />
            </>
          )}
          <Toggle on={c.bomb} change={(bomb) => set({ bomb })}>
            <Bomb />
            Bomb pot next hand
          </Toggle>
          <Toggle on={!!c.bombEvery} change={(v) => set({ bombEvery: v ? 5 : 0 })}>
            <Repeat2 />
            Recurring bomb pots
          </Toggle>
          {!!c.bombEvery && (
            <NumberBox
              label="Every N hands"
              n={c.bombEvery}
              set={(bombEvery) => set({ bombEvery })}
            />
          )}
          {(c.bomb || !!c.bombEvery) && (
            <>
              <NumberBox
                label="Bomb ante per player"
                decimal
                n={c.ante}
                set={(ante) => set({ ante })}
              />
              <Toggle on={c.double} change={(double) => set({ double })}>
                Double board
              </Toggle>
            </>
          )}
          <label>
            Bomb pot game
            <select
              value={c.bombGame}
              onChange={(e) => set({ bombGame: e.target.value as Game | "" })}
            >
              <option value="">Current game</option>
              {games.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <Toggle on={c.rabbit} change={(rabbit) => set({ rabbit })}>
            Rabbit hunting
          </Toggle>
          {c.rabbit && (
            <small>
              After an early fold, show the remaining board cards automatically and save them in
              hand history.
            </small>
          )}
          <Toggle on={!!c.seven} change={(v) => set({ seven: v ? 2 * c.bb : 0 })}>
            7–2 offsuit · Hold’em
          </Toggle>
          {!!c.seven && (
            <NumberBox
              label="Bounty from each player"
              n={c.seven}
              decimal
              set={(seven) => set({ seven })}
            />
          )}
          <Toggle on={!!c.stand} change={(v) => set({ stand: v ? 2 * c.bb : 0 })}>
            Stand Up
          </Toggle>
          {!!c.stand && (
            <NumberBox
              label="Bounty per seated winner"
              n={c.stand}
              decimal
              set={(stand) => set({ stand })}
            />
          )}
          <Toggle on={c.straddle} change={(straddle) => set({ straddle })}>
            UTG straddle · 2 BB with 3+ players
          </Toggle>
          <Toggle
            on={!!c.forced}
            change={(v) => set({ forced: v ? Math.max(1, Math.round(c.bb / 5)) : 0 })}
          >
            Regular ante
          </Toggle>
          {!!c.forced && (
            <NumberBox
              label="Ante per player"
              decimal
              n={c.forced}
              set={(forced) => set({ forced })}
            />
          )}
        </div>
      )}
    </>
  )
}
function Lobby({
  send,
  busy,
  open,
  invite,
  allowed,
}: {
  allowed: boolean
  send: SendFn
  busy: boolean
  open: (p: Panel) => void
  invite: string
}) {
  const [c, update] = useState<Config>(defaultConfig),
    join = !!invite,
    code = invite,
    [name, setName] = useState("")
  useEffect(() => {
    setName(localStorage.getItem("rc-name") || "")
  }, [])
  return (
    <main className="lobby">
      <header>
        <Logo />
        <div className="row">
          <a className="modeLink" href="/blackjack" target="_blank" rel="noopener">
            Blackjack
          </a>
          <span className="playOnly">
            <Coins />
            Play chips only
          </span>
          <button className="helpBtn" onClick={() => open("help")}>
            <CircleHelp />
            How to play
          </button>
        </div>
      </header>
      <section className="home">
        <div className="hero">
          <h1>
            Poker night,
            <br />
            <em>your rules.</em>
          </h1>
          <div className="photo">
            <img src="/lobby.png" alt="A pair of aces and stacks of purple and lime poker chips" />
          </div>
        </div>
        <form
          className="setup"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!name.trim()) return
            await send(
              join
                ? { type: "watch", name: name.trim(), code }
                : { type: "create", config: c, name: name.trim() },
            )
          }}
        >
          <h2>{join ? "Join the table" : allowed ? "Host a table" : "Waiting for the host"}</h2>
          {!join && !allowed ? (
            <p>The table will appear here automatically when the host opens it.</p>
          ) : (
            <>
              {join && (
                <p className="watchNote">
                  You’ll start as a spectator. Pick an open seat at the table whenever you’re ready
                  to play.
                </p>
              )}
              <label>
                Your name
                <div className="input">
                  <UserRound />
                  <input
                    placeholder="Enter your name"
                    autoComplete="nickname"
                    value={name}
                    required
                    maxLength={18}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              </label>
              {!join && <Options c={c} update={update} />}
              <button className="primary big" disabled={busy || !name.trim()}>
                {join ? (
                  <>
                    <Eye />
                    Join table
                  </>
                ) : (
                  "Create table"
                )}
              </button>
            </>
          )}
        </form>
      </section>
    </main>
  )
}

const faces = ["", "🦊", "🐯", "🐼", "🐙", "🐸", "🦁", "🐺", "🐵"]
function Avatars({ current, choose }: { current: number; choose: (i: number) => void }) {
  return (
    <div className="seatpick">
      {faces.map((f, i) => (
        <button type="button" key={i} aria-pressed={i === current} onClick={() => choose(i)}>
          {f || "Initial"}
        </button>
      ))}
    </div>
  )
}
function Avatar({ p }: { p: Player }) {
  return (
    <span
      className="avatar"
      style={{ "--h": parseInt(p.id.slice(0, 3), 16) % 360 } as CSSProperties}
    >
      {faces[p.avatar] || p.name.charAt(0).toUpperCase()}
    </span>
  )
}
function Invite({ state: s, copy }: { state: State; copy: (t: string) => void }) {
  const url = location.origin + (location.search.includes("room=") ? "/?room=" + s.code : "/")
  return (
    <>
      <p>Friends can use this link to join the active table. No code needed.</p>
      <label>
        Invite link
        <div className="input">
          <input readOnly value={url} onFocus={(e) => e.target.select()} />
        </div>
      </label>
      <button className="primary" onClick={() => copy(url)}>
        <Link2 />
        Copy invite link
      </button>
    </>
  )
}
function Players({ s, submit, send }: { s: State; submit: SendFn; send: SendFn }) {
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
function Stats({ s }: { s: State }) {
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
function Settings({ s, submit }: { s: State; submit: SendFn }) {
  const [c, update] = useState(s.next)
  const [appearance, toggle] = useState(false),
    [felt, pickFelt] = useState(s.felt),
    [deckStyle, pickDeck] = useState(s.deckStyle)
  return (
    <>
      <div className="tabs">
        <button aria-pressed={!appearance} onClick={() => toggle(false)}>
          Game rules
        </button>
        <button aria-pressed={appearance} onClick={() => toggle(true)}>
          Table & cards
        </button>
      </div>
      {appearance ? (
        <div className="vertical">
          <div className="sample" data-felt={felt} data-deck={deckStyle}>
            <div className="miniFelt">
              {[12, 24, 36, 48, -1].map((id) => (
                <Card key={id} id={id} />
              ))}
            </div>
          </div>
          <div>
            <strong>Table felt</strong>
            <div className="themeGrid">
              {felts.map((v, i) => (
                <button key={v} data-felt={i} aria-pressed={felt === i} onClick={() => pickFelt(i)}>
                  <i />
                  {v}
                </button>
              ))}
            </div>
          </div>
          <div>
            <strong>Playing cards</strong>
            <div className="themeGrid deckGrid">
              {decks.map((v, i) => (
                <button
                  key={v}
                  data-deck={i}
                  aria-pressed={deckStyle === i}
                  onClick={() => pickDeck(i)}
                >
                  <Card id={25} />
                  <Card id={-1} />
                  {v}
                </button>
              ))}
            </div>
          </div>
          <button
            className="primary"
            onClick={() => submit({ type: "appearance", felt, deckStyle })}
          >
            Apply to everyone
          </button>
        </div>
      ) : (
        <form
          className="vertical"
          onSubmit={(e) => {
            e.preventDefault()
            submit({ type: "config", num: s.num, config: c })
          }}
        >
          <p>Game and blind changes start next hand. Timer changes apply immediately.</p>
          <Options c={c} update={update} full />
          <button className="primary">Save settings</button>
        </form>
      )}
    </>
  )
}
function Actions({ s, send, busy }: { s: State; send: SendFn; busy: boolean }) {
  const h = s.hand!,
    a = h.legal!
  const [bet, setBet] = useState(value(a.min))
  const total = cents(bet)
  const choose = (amt: number) => setBet(value(Math.max(a.min, Math.min(a.max, amt))))
  const act = (kind: string, target?: number) =>
    send({ type: "act", kind, target, seq: h.seq, num: h.num })
  return (
    <div className="actions">
      <div className="row core">
        <button className="fold" disabled={busy} onClick={() => act("fold")}>
          Fold
        </button>
        <button disabled={busy} onClick={() => act(a.call ? "call" : "check")}>
          {a.call ? "Call " + money(a.call) : "Check"}
        </button>
      </div>
      {a.raise && (
        <div className="betting">
          <div className="row presets">
            {[1 / 3, 0.5, 0.75, 1].map((f, i) => (
              <button key={i} onClick={() => choose(a.high + Math.floor((a.potTo - a.high) * f))}>
                {["⅓", "½", "¾", "Pot"][i]}
              </button>
            ))}
            <button onClick={() => choose(a.max)}>{a.max === a.allIn ? "All-in" : "Max"}</button>
          </div>
          <div className="row slide">
            <button
              className="icon"
              onClick={() => choose(total - h.opts.bb)}
              aria-label="Decrease"
            >
              <Minus />
            </button>
            <input
              type="range"
              min={a.min}
              max={a.max}
              value={Math.max(a.min, total)}
              aria-label="Bet slider"
              onChange={(e) => choose(+e.target.value)}
            />
            <button
              className="icon"
              onClick={() => choose(total + h.opts.bb)}
              aria-label="Increase"
            >
              <Plus />
            </button>
            <input
              className="little"
              type="number"
              inputMode="decimal"
              step=".01"
              value={bet}
              aria-label="Bet total"
              min={value(a.min)}
              max={value(a.max)}
              onChange={(e) => setBet(e.target.value)}
            />
          </div>
        </div>
      )}
      {a.raise && (
        <button
          className="primary"
          disabled={total < a.min || total > a.max || busy}
          onClick={() => act("raise", total)}
        >
          {total === a.allIn ? "All-in" : a.high ? "Raise to" : "Bet"} {total >= 0 && money(total)}
        </button>
      )}
    </div>
  )
}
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
function Countdown({ end, offset }: { end: number; offset: number }) {
  const [t, set] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => set(Date.now()), 250)
    return () => clearInterval(id)
  }, [])
  return <span className="clock">{Math.max(0, Math.ceil((end - t - offset) / 1000))}s</span>
}
function Felt({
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
function HistoryPanel({ s }: { s: State }) {
  const [which, show] = useState(0)
  return (
    <>
      <div className="seatpick">
        {["Activity", "Hands", "Ledger"].map((tab, i) => (
          <button key={tab} aria-pressed={which === i} onClick={() => show(i)}>
            {tab}
          </button>
        ))}
      </div>
      <div className="events">
        {[s.log, s.history, s.ledger][which].length ? (
          [s.log, s.history, s.ledger][which].map((event, i) => <div key={i}>{event}</div>)
        ) : (
          <p>No entries yet.</p>
        )}
      </div>
    </>
  )
}
function Chat({ s, send }: { s: State; send: SendFn }) {
  const [msg, write] = useState(""),
    messages = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight
  }, [s.chat.at(-1)?.at])
  return (
    <>
      <div className="events" ref={messages}>
        {s.chat.length ? (
          s.chat.map((m, i) => (
            <div key={i}>
              <b>{m.name}</b> &nbsp; {m.text}
            </div>
          ))
        ) : (
          <p>Say hello to your table.</p>
        )}
      </div>
      <div className="seatpick">
        {["👍", "🔥", "😂", "👏", "😮", "🫡"].map((t) => (
          <button key={t} onClick={() => send({ type: "chat", text: t })}>
            {t}
          </button>
        ))}
      </div>
      <form
        className="row"
        onSubmit={async (e) => {
          e.preventDefault()
          if (msg.trim() && (await send({ type: "chat", text: msg }))) write("")
        }}
      >
        <input
          maxLength={240}
          value={msg}
          onChange={(e) => write(e.target.value)}
          placeholder="Message the table"
          aria-label="Chat message"
        />
        <button aria-label="Send">
          <Send />
        </button>
      </form>
    </>
  )
}
class EquityBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? <small>Equity unavailable</small> : this.props.children
  }
}
function Odds({ h, s }: { h: H; s: State }) {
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
function Runouts({ h, send, host }: { h: H; send: SendFn; host: boolean }) {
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
const previews: [string, Effect][] = [
  ["Deal", "deal"],
  ["Flop", "board"],
  ["Check", "check"],
  ["Fold", "fold"],
  ["Call", "call"],
  ["Bet", "bet"],
  ["Raise", "raise"],
  ["All-in", "allin"],
  ["Win pot", "win"],
]
function Tools({ s, open }: { s: State; open: (p: Panel) => void }) {
  const [mute, setMute] = useState(() => localStorage.getItem("rc-quiet") === "yes")
  const [volume, volumeTo] = useState(soundVolume),
    [options, show] = useState(false)
  const last = useRef(s.hand)
  const quiet = (yes: boolean) => {
    localStorage.setItem("rc-quiet", yes ? "yes" : "no")
    setMute(yes)
    if (yes) silence()
    else {
      if (!volume) {
        setVolume(70)
        volumeTo(70)
      }
      unlock()
    }
  }
  useEffect(() => {
    const plan = tableSounds(last.current, s.hand)
    last.current = s.hand
    if (!mute && !options) void playHits(plan)
  }, [s.hand, mute, options])
  useEffect(() => {
    const hide = () => {
      if (document.hidden) silence()
    }
    document.addEventListener("visibilitychange", hide)
    return () => {
      document.removeEventListener("visibilitychange", hide)
      silence()
    }
  }, [])
  return (
    <>
      {!s.spectator && (
        <button onClick={() => open("chat")}>
          <MessageCircle />
          Chat
        </button>
      )}
      <div className="volumeTools">
        <button
          className="icon"
          aria-pressed={mute}
          aria-label={mute ? "Enable sounds" : "Mute sounds"}
          title={mute ? "Enable sounds" : "Mute sounds"}
          onClick={() => {
            quiet(!mute)
            if (mute) void playHits([["call", 0, 1]])
          }}
        >
          {mute || !volume ? <VolumeX /> : <Volume2 />}
        </button>
        <button
          className="icon soundOptions"
          title="Sound settings"
          aria-label="Sound settings"
          onClick={() => {
            silence()
            show(true)
          }}
        >
          <ChevronDown />
        </button>
      </div>
      {options && (
        <Modal name="sounds" close={() => show(false)}>
          <label>
            Volume · {mute ? "Muted" : volume + "%"}
            <input
              type="range"
              min={0}
              max={100}
              value={volume}
              aria-label="Table volume"
              onChange={(e) => {
                const level = Number(e.target.value)
                if (mute && level) quiet(false)
                if (!level) quiet(true)
                volumeTo(level)
                setVolume(level)
              }}
            />
          </label>
          <div className="previewGrid">
            {previews.map(([label, effect]) => (
              <button
                key={effect}
                onClick={() => {
                  silence()
                  quiet(false)
                  void playHits(
                    effect === "deal"
                      ? [
                          ["deal", 0, 0.74],
                          ["deal", 98, 0.65],
                          ["deal", 202, 0.76],
                        ]
                      : effect === "board"
                        ? [
                            ["board", 0, 0.68],
                            ["board", 82, 0.68],
                            ["board", 164, 0.68],
                          ]
                        : [[effect, 0, effect === "win" ? 0.87 : 1]],
                  )
                }}
              >
                <Play />
                {label}
              </button>
            ))}
          </div>
          <small>Tap a sound to preview it and turn audio on.</small>
        </Modal>
      )}
      {!s.spectator && (
        <button className="icon" title="Change avatar" onClick={() => open("profile")}>
          <Avatar p={s.players.find((p) => p.id === s.me)!} />
        </button>
      )}
    </>
  )
}
function Table({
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

function fresh() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("")
}
type TableReply = State & { same?: boolean; left?: boolean }
const seatGone = (error: unknown) =>
  error instanceof GameError &&
  /no longer seated|has closed|No table|valid six-character|expired/i.test(error.message)

class TableBoundary extends Component<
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
export default function Page() {
  const [s, set] = useState<State | null>(null),
    [allowed, allow] = useState(false),
    [invite, prefill] = useState(""),
    [panel, open] = useState<Panel>(""),
    [busy, lock] = useState(false),
    [toast, note] = useState(""),
    [online, onlineSet] = useState(true)
  const [watchName, setWatchName] = useState("")
  const claiming = useRef(false),
    socket = useRef<GameSocket | null>(null)
  // An interrupted join may already have claimed a chair. Recover with a
  // read-only sync using that key before falling back to spectator mode.
  const seating = useRef<{ key: string; code?: string; name?: string } | null>(null)
  const key = useRef(""),
    pending = useRef(false),
    tm = useRef(0),
    state = useRef<State | null>(null),
    offset = useRef(0)
  const notify = (t: string) => {
    note(t)
    clearTimeout(tm.current)
    tm.current = window.setTimeout(() => note(""), 3600)
  }
  const reset = (code: string, reconnect = true) => {
    sessionStorage.removeItem("watch-" + code)
    if (localStorage.getItem("rc-" + code) === key.current) localStorage.removeItem("rc-" + code)
    seating.current = null
    key.current = ""
    state.current = null
    set(null)
    open("")
    prefill("")
    history.replaceState(null, "", "/")
    if (reconnect) socket.current?.reconnect()
  }
  const apply = (r: State) => {
    const previous = state.current
    if (
      previous &&
      (previous.code !== r.code || previous.rev > r.rev || (!previous.spectator && r.spectator))
    )
      return
    state.current = r
    offset.current = r.now - Date.now()
    set(r)
  }
  const enter = (r: State, k: string, name?: string) => {
    key.current = k
    claiming.current = false
    seating.current = null
    if (r.spectator) {
      setWatchName(name || "")
      sessionStorage.setItem("watch-" + r.code, name || "")
    } else {
      localStorage.setItem("rc-" + r.code, k)
      sessionStorage.removeItem("watch-" + r.code)
    }
    if (name) localStorage.setItem("rc-name", name)
    apply(r)
  }
  useEffect(() => {
    window.addEventListener("pointerdown", unlock)
    window.addEventListener("click", unlock)
    window.addEventListener("keydown", unlock)
    const fragment = new URLSearchParams(location.hash.slice(1)).get("host")
    if (fragment && /^[a-f0-9]{64}$/.test(fragment)) {
      claiming.current = true
      localStorage.setItem("sd-owner", fragment)
      history.replaceState(null, "", "/")
    }
    return () => {
      clearTimeout(tm.current)
      window.removeEventListener("pointerdown", unlock)
      window.removeEventListener("click", unlock)
      window.removeEventListener("keydown", unlock)
    }
  }, [])
  useEffect(() => {
    async function subscribe(request: RequestGame) {
      async function recoverSeat(code: string) {
        const attempt = seating.current
        if (!attempt || (attempt.code && attempt.code !== code)) return false
        try {
          const seat = await request<State>({ type: "sync", code, key: attempt.key })
          enter(seat, attempt.key, attempt.name)
          return true
        } catch (e) {
          if (!seatGone(e)) throw e
          seating.current = null
          return false
        }
      }
      const active = state.current
      if (active) {
        if (active.spectator && (await recoverSeat(active.code))) return
        try {
          const r = await request<State>({
            type: active.spectator ? "watch" : "sync",
            code: active.code,
            key: key.current,
          })
          if (state.current?.code === active.code) apply(r)
          return
        } catch (e) {
          if (!seatGone(e)) throw e
          reset(active.code, false)
          notify((e as Error).message)
        }
      }

      const owner = localStorage.getItem("sd-owner") || undefined
      const data = await request<{ code: string; hostAllowed: boolean }>({
        type: "lobby",
        key: fresh(),
        owner,
      })
      let legacy = new URLSearchParams(location.search).get("room")?.toUpperCase()
      if (legacy && legacy !== data.code) {
        try {
          await request({ type: "seats", code: legacy, key: fresh() })
        } catch (e) {
          if (!seatGone(e)) throw e
          localStorage.removeItem("rc-" + legacy)
          sessionStorage.removeItem("watch-" + legacy)
          history.replaceState(null, "", "/")
          legacy = undefined
        }
      }
      const code = legacy || data.code
      allow(data.hostAllowed)
      prefill(code)
      if (!data.code) claiming.current = false
      if (!code) {
        seating.current = null
        return
      }
      if (await recoverSeat(code)) return
      const saved = localStorage.getItem("rc-" + code)
      const watching = sessionStorage.getItem("watch-" + code)
      const restore = claiming.current && data.hostAllowed && !legacy
      if (!saved && !restore && !watching) return
      const keyNow = restore || !saved ? fresh() : saved
      if (restore) {
        claiming.current = false
        seating.current = { key: keyNow, code }
      }
      try {
        const r = await request<State>({
          type: restore ? "restore" : saved ? "sync" : "watch",
          key: keyNow,
          code,
          owner: restore ? owner : undefined,
        })
        enter(r, keyNow, r.spectator ? watching || undefined : undefined)
      } catch (e) {
        if (!seatGone(e)) throw e
        seating.current = null
        localStorage.removeItem("rc-" + code)
        sessionStorage.removeItem("watch-" + code)
        if (legacy) history.replaceState(null, "", "/")
      }
    }
    const client = gameSocket<State>("/api/table", {
      subscribe,
      status: onlineSet,
      receive(message) {
        const current = state.current
        if (message.event === "lobby") {
          if (!current) prefill(message.body.code)
        } else if (current && current.code === message.body.code) {
          if (message.event === "reset") {
            reset(current.code)
            notify(message.body.error)
          } else if (
            message.body.spectator === current.spectator &&
            message.body.me === current.me
          ) {
            apply(message.body)
          }
        }
      },
    })
    socket.current = client
    let syncing = false
    const heartbeat = window.setInterval(async () => {
      const active = state.current
      if (!active || active.spectator || active.host !== active.me || !client.ready || syncing)
        return
      syncing = true
      try {
        const r = await client.request<TableReply>({
          type: "sync",
          key: key.current,
          code: active.code,
          rev: active.rev,
        })
        if (socket.current === client && state.current?.code === active.code && !r.same) apply(r)
      } catch (e) {
        if (socket.current !== client || state.current?.code !== active.code) return
        if (seatGone(e)) {
          reset(active.code)
          notify((e as Error).message)
        } else if (e instanceof GameError) client.reconnect()
      } finally {
        syncing = false
      }
    }, 7000)
    return () => {
      socket.current = null
      clearInterval(heartbeat)
      client.close()
    }
  }, [])
  const send: SendFn = async (data) => {
    if (pending.current) return false
    if (s?.spectator && data.type === "leave") {
      reset(s.code)
      return true
    }
    const client = socket.current
    if (!client?.ready) {
      notify("Reconnecting…")
      return false
    }
    pending.current = true
    lock(true)
    note("")
    const k = s ? key.current : fresh()
    if (data.type === "join" || data.type === "create")
      seating.current = { key: k, code: s?.code, name: data.name }
    try {
      const r = await client.request<TableReply>({
        key: k,
        code: s?.code,
        rev: s?.rev,
        ...data,
        owner: data.type === "create" ? localStorage.getItem("sd-owner") || undefined : undefined,
      })
      if (socket.current !== client || (s && state.current?.code !== s.code)) return false
      if (r.left) {
        reset(s!.code)
        return true
      }
      if (!s || data.type === "join") {
        enter(r, k, data.name)
        if (!location.search) history.replaceState(null, "", "/")
      } else apply(r)
      return true
    } catch (e) {
      if (socket.current !== client || (s && state.current?.code !== s.code)) return false
      if (e instanceof GameError) seating.current = null
      const message = (e as Error).message
      if (data.type === "join" && /name/i.test(message)) open("name")
      if (seatGone(e) && (s?.code || data.code)) reset(s?.code || data.code!)
      notify(message)
      return false
    } finally {
      pending.current = false
      if (socket.current === client) lock(false)
    }
  }
  const submit: SendFn = async (data) => {
    const ok = await send(data)
    if (ok) open("")
    return ok
  }
  const copy = async (t: string) => {
    try {
      await navigator.clipboard.writeText(t)
      notify("Copied to clipboard")
    } catch {
      notify("Select the link to copy it.")
    }
  }
  return (
    <>
      {s ? (
        <TableBoundary
          key={s.code}
          recover={async () => {
            const current = key.current
            const client = socket.current
            if (!client?.ready) throw new Error("Reconnecting…")
            const latest = await client.request<State>({
              type: s.spectator ? "watch" : "sync",
              code: s.code,
              key: current,
            })
            if (current === key.current && state.current?.code === s.code) apply(latest)
          }}
        >
          <Table
            s={s}
            watchName={watchName}
            busy={busy}
            send={send}
            open={open}
            offset={offset.current}
          />
        </TableBoundary>
      ) : (
        <Lobby allowed={allowed} key={invite} invite={invite} send={send} busy={busy} open={open} />
      )}
      {panel && (
        <Modal name={panel} close={() => open("")}>
          {panel === "help" && <Help />}
          {s && (
            <>
              {panel === "name" && s.spectator && (
                <form
                  className="vertical"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const name = String(new FormData(e.currentTarget).get("name") || "").trim()
                    if (!name) return
                    setWatchName(name)
                    sessionStorage.setItem("watch-" + s.code, name)
                    localStorage.setItem("rc-name", name)
                    note("")
                    open("")
                  }}
                >
                  <label>
                    Your name
                    <div className="input">
                      <UserRound />
                      <input
                        name="name"
                        defaultValue={watchName}
                        required
                        maxLength={18}
                        autoComplete="off"
                      />
                    </div>
                  </label>
                  <button className="primary">Save name</button>
                </form>
              )}
              {panel === "players" && <Players s={s} submit={submit} send={send} />}
              {panel === "invite" && <Invite state={s} copy={copy} />}
              {panel === "settings" && <Settings s={s} submit={submit} />}
              {panel === "stats" && <Stats s={s} />}
              {panel === "log" && <HistoryPanel s={s} />}
              {panel === "chat" && <Chat s={s} send={send} />}
              {panel === "profile" && (
                <Avatars
                  current={s.players.find((p) => p.id === s.me)!.avatar}
                  choose={(avatar) => submit({ type: "avatar", avatar })}
                />
              )}
              {panel === "void" && (
                <>
                  <p>Every bet will be returned. This hand won’t count toward session stats.</p>
                  <button
                    className="danger"
                    onClick={() => submit({ type: "void", num: s.hand?.num })}
                  >
                    Void and refund bets
                  </button>
                </>
              )}
              {panel === "leave" &&
                (s.spectator ? (
                  <>
                    <p>You can return to watch or take a seat at any time.</p>
                    <button className="secondary" onClick={() => submit({ type: "leave" })}>
                      Stop watching
                    </button>
                  </>
                ) : s.me === s.host ? (
                  <>
                    <p>
                      Closing ends the game for everyone. Download your stats first if you want a
                      copy.
                    </p>
                    <button onClick={() => open("stats")}>View stats</button>
                    <button className="danger" onClick={() => submit({ type: "close" })}>
                      End table for everyone
                    </button>
                  </>
                ) : (
                  <>
                    <p>
                      You’ll give up your seat. If you’re still in a hand, your turn will
                      automatically check or fold.
                    </p>
                    <button className="danger" onClick={() => submit({ type: "leave" })}>
                      Leave table
                    </button>
                  </>
                ))}
            </>
          )}
          {toast && (
            <div className="notice" role="status">
              {toast}
            </div>
          )}
        </Modal>
      )}
      {!panel && (toast || !online) && (
        <div className="notice" role="status">
          {toast || "Reconnecting…"}
        </div>
      )}
    </>
  )
}
