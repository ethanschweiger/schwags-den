import { best, describe, randomIndex, shuffle } from "./cards.ts"
import {
  felts,
  decks,
  games,
  bombHand,
  capacity,
  count,
  money,
  roundNames,
  type Config,
} from "./shared.ts"

export class Invalid extends Error {}
function check(ok: unknown, msg = "Invalid request."): asserts ok {
  if (!ok) throw new Invalid(msg)
}
function amount(n: number, lo = 1, hi = 10000000000) {
  check(Number.isSafeInteger(n) && n >= lo && n <= hi, "Check the chip amount or timer range.")
  return n
}
export function config(c: Config): Config {
  check(
    c &&
      games.includes(c.game) &&
      Array.isArray(c.mix) &&
      c.mix.length <= 4 &&
      c.mix.every((g) => games.includes(g)),
  )
  check(c.bb >= c.sb, "Big blind must be at least the small blind.")
  const mix = Array.from(new Set(c.mix))
  check(
    !mix.length || (mix.length >= 2 && mix.includes(c.game)),
    "Select at least two games, including the current game.",
  )
  return {
    game: c.game,
    sb: amount(c.sb),
    bb: amount(c.bb),
    timer: c.timer === 0 ? 0 : amount(c.timer, 5, 600),
    mix,
    every: amount(c.every, 1, 100),
    bomb: c.bomb === true,
    double: c.double === true,
    ante: amount(c.ante),
    bombEvery: amount(c.bombEvery, 0, 100),
    orbit: !!c.orbit,
    bombGame: c.bombGame && games.includes(c.bombGame) ? c.bombGame : "",
    rabbit: !!c.rabbit,
    seven: amount(c.seven ?? 0, 0),
    stand: amount(c.stand ?? 0, 0),
    forced: amount(c.forced ?? 0, 0),
    straddle: !!c.straddle,
  }
}
function player(key: string, name: string) {
  check(
    typeof name === "string" &&
      name.trim().length > 0 &&
      name.trim().length <= 18 &&
      // oxlint-disable-next-line no-control-regex -- Player names must exclude ASCII controls.
      !/[\x00-\x1f\x7f]/.test(name),
    "Enter a name up to 18 characters.",
  )
  return {
    key,
    id: crypto.randomUUID() as string,
    name: name.trim(),
    stack: 0,
    sit: false,
    gone: false,
    position: 0,
    avatar: 0,
    queued: null as number | null,
    kicking: false,
    hands: 0,
    won: 0,
    vol: 0,
    normal: 0,
    net: 0,
  }
}
type Player = ReturnType<typeof player>
type Seat = {
  id: string
  cards: number[]
  shown: boolean[]
  locked?: boolean
  paid: number
  bet: number
  last: number
  fold: boolean
  voluntary: boolean
  label: string
  prize: number
  refund: number
}
type Hand = {
  sound?: string
  num: number
  options: Config
  deck: number[]
  seats: Seat[]
  boards: number[][]
  street: number
  high: number
  step: number
  actor: number
  phase: "play" | "run" | "done"
  until: number
  seq: number
  bomb: boolean
  runs: number
  summary: string[]
  before: number
  aggressor: string
  choices: number[]
  runStart: number[][]
  rabbit: boolean
  order: string[]
  rotationBefore: number
  lastButton: string
}
export type Room = {
  felt?: number
  deckStyle?: number
  code: string
  players: Player[]
  next: Config
  hand: Hand | null
  button: string
  progress: number
  num: number
  completed: number
  log: string[]
  closed: boolean
  auto: number
  pause: string
  remaining: number
  hostSeen: number
  standing: string[]
  entrants: string[]
  chat: { name: string; text: string; at: number }[]
  ledger: string[]
  history: string[]
  orbitSize: number
}
function log(r: Room, s: string) {
  r.log.unshift(s)
  r.log.length = Math.min(180, r.log.length)
}
export function create(code: string, key: string, name: string, opts: Config): Room {
  const p = player(key, name)
  return {
    code,
    players: [p],
    next: config(opts),
    hand: null,
    button: "",
    progress: 0,
    num: 0,
    completed: 0,
    auto: 0,
    pause: "",
    remaining: 0,
    hostSeen: Date.now(),
    standing: [],
    entrants: [],
    chat: [],
    ledger: [],
    history: [],
    orbitSize: 0,
    log: [p.name + " opened the table."],
    closed: false,
  }
}
const people = (r: Room) => r.players.filter((p) => !p.gone)
const get = (r: Room, s: Seat) => r.players.find((p) => p.id === s.id)!
const pot = (h: Hand) => h.seats.reduce((n, s) => n + s.paid, 0)
const funded = (r: Room) => people(r).filter((p) => p.stack > 0 && !p.sit)
function ready(r: Room) {
  const sorted = r.players.slice().sort((a, b) => a.position - b.position)
  const pos = sorted.findIndex((p) => p.id === r.button)
  const ring = [...sorted.slice(pos + 1), ...sorted.slice(0, pos + 1)]
  return ring.filter((p) => !p.gone && p.stack > 0 && !p.sit)
}
function transfer(r: Room, s: Seat, target: number) {
  const p = get(r, s)
  const n = Math.min(p.stack, target - s.bet)
  check(n >= 0)
  p.stack -= n
  s.paid += n
  s.bet += n
}
function deal(r: Room) {
  check(!r.hand || r.hand.phase === "done", "A hand is already in progress.")
  let players = ready(r)
  check(players.length >= 2, "Set stacks for at least two active players.")
  if (!r.button) {
    const start = randomIndex(players.length)
    players = [...players.slice(start), ...players.slice(0, start)]
  }
  const options = { ...r.next }
  const bomb = bombHand(options, r.completed)
  if (bomb && options.bombGame) options.game = options.bombGame
  r.auto = 0
  players = players.slice(0, capacity(options))
  if (!r.progress) r.orbitSize = ready(r).length
  const deck = shuffle()
  const seats: Seat[] = players.map((p) => ({
    id: p.id,
    cards: [],
    shown: Array(count(options.game)).fill(false),
    paid: 0,
    bet: 0,
    last: -1,
    fold: false,
    voluntary: false,
    label: "",
    prize: 0,
    refund: 0,
  }))
  for (let k = 0; k < count(options.game); k++)
    for (let i = 1; i <= seats.length; i++) seats[i % seats.length].cards.push(deck.pop()!)
  const h: Hand = {
    num: ++r.num,
    options,
    deck,
    seats,
    boards: bomb && options.double ? [[], []] : [[]],
    street: 0,
    high: 0,
    step: options.bb,
    actor: -1,
    phase: "play",
    until: 0,
    seq: 0,
    bomb,
    runs: 1,
    summary: [],
    aggressor: "",
    choices: [],
    runStart: [],
    rabbit: false,
    order: [],
    lastButton: r.button,
    rotationBefore: r.progress,
    before: players.reduce((n, p) => n + p.stack, 0),
  }
  r.hand = h
  r.button = seats[0].id
  if (r.next.mix.length && ++r.progress >= r.next.every * (r.next.orbit ? r.orbitSize : 1)) {
    const m = r.next.mix
    r.next.game = m[(m.indexOf(r.next.game) + 1) % m.length]
    r.progress = 0
  }
  r.next.bomb = false
  log(
    r,
    "Hand #" +
      h.num +
      " · " +
      options.game +
      (bomb
        ? options.double
          ? " · Double bomb"
          : " · Bomb pot"
        : " · " + money(options.sb) + " / " + money(options.bb)),
  )
  let after = 0
  if (bomb) {
    for (const s of seats) {
      transfer(r, s, options.ante)
      s.bet = 0
    }
    log(r, "Bomb ante · " + money(options.ante))
    street(h)
  } else {
    if (options.forced)
      for (const s of seats) {
        transfer(r, s, options.forced)
        s.bet = 0
      }
    const sb = seats.length === 2 ? 0 : 1
    after = sb + 1
    transfer(r, seats[sb], options.sb)
    seats[sb].label = "SB"
    transfer(r, seats[after], options.bb)
    seats[after].label = "BB"
    h.high = options.bb
    if (
      options.straddle &&
      seats.length > 2 &&
      get(r, seats[3 % seats.length]).stack >= options.bb * 2
    ) {
      after = 3 % seats.length
      transfer(r, seats[after], options.bb * 2)
      seats[after].label = "Straddle"
      h.high = h.step = 2 * options.bb
    }
  }
  advance(r, after)
}
function street(h: Hand) {
  h.street++
  h.aggressor = ""
  for (const b of h.boards) b.push(...h.deck.splice(0, h.street === 1 ? 3 : 1))
  for (const s of h.seats) {
    s.last = -1
    s.bet = 0
    if (!s.fold) s.label = ""
  }
  h.high = 0
  h.step = h.options.bb
}
function advance(r: Room, after: number) {
  const h = r.hand!
  h.actor = -1
  h.until = 0
  h.seq++
  const active = h.seats.filter((s) => !s.fold)
  if (active.length === 1) {
    settle(r)
    return
  }
  const free = active.filter((s) => get(r, s).stack > 0)
  if (free.length <= 1) h.high = Math.max(...active.map((s) => s.bet))
  for (let k = 1; k <= h.seats.length; k++) {
    const i = (after + k) % h.seats.length
    const s = h.seats[i]
    if (!free.includes(s) || (s.bet >= h.high && (s.last >= 0 || free.length === 1))) continue
    h.actor = i
    h.until = r.next.timer ? Date.now() + r.next.timer * 1000 : 0
    if (get(r, s).gone) action(r, s.bet < h.high ? "fold" : "check", 0)
    return
  }
  if (h.street === 3) {
    settle(r)
    return
  }
  if (free.length <= 1) {
    h.phase = "run"
    h.runStart = h.boards.map((b) => b.slice())
    log(r, "All-in · waiting for the host to choose the runout.")
    return
  }
  street(h)
  log(r, roundNames[h.street])
  advance(r, 0)
}
export function legal(r: Room) {
  const h = r.hand!,
    s = h.seats[h.actor],
    p = get(r, s)
  const due = Math.max(0, h.high - s.bet)
  const maxStack = p.stack + s.bet
  const potTo = h.high + pot(h) + due
  const max = h.options.game === games[0] ? maxStack : Math.min(maxStack, potTo)
  // A small bomb pot can be below the big blind. A full pot opener sets this street’s raise increment.
  const step = !h.high && h.options.game !== games[0] ? Math.min(h.step, potTo) : h.step
  const min = Math.min(maxStack, h.high + step)
  const reopen = s.last < 0 || h.high - s.last >= h.step
  const raise =
    reopen &&
    max >= min &&
    max > h.high &&
    h.seats.some((o) => !o.fold && o !== s && get(r, o).stack > 0)
  return {
    call: Math.min(p.stack, due),
    raise,
    step,
    min,
    max,
    high: h.high,
    potTo,
    allIn: maxStack,
  }
}
function action(r: Room, kind: string, target: number) {
  const h = r.hand!,
    s = h.seats[h.actor],
    p = get(r, s)
  const a = legal(r)
  if (kind === "fold") {
    s.fold = true
    s.label = "Fold"
  } else if (kind === "check" && a.call === 0) s.label = "Check"
  else if (kind === "call" && a.call > 0) {
    transfer(r, s, h.high)
    if (!h.street) s.voluntary = true
    s.label = "Call " + money(a.call)
  } else if (kind === "raise" && a.raise) {
    amount(target, a.min, a.max)
    transfer(r, s, target)
    if (!h.street) s.voluntary = true
    s.label = (h.high ? "Raise to " : "Bet ") + money(target)
    h.aggressor = s.id
    h.step = Math.max(a.step, target - h.high)
    h.high = target
  } else throw new Invalid("That action is unavailable.")
  if (p.stack === 0) s.label = "All-in " + money(s.bet)
  h.sound = p.stack === 0 ? "allin" : kind === "raise" && s.label.startsWith("Bet") ? "bet" : kind
  s.last = h.high
  log(r, p.name + " · " + s.label)
  advance(r, h.actor)
}

function pots(h: Hand) {
  const levels = [...new Set(h.seats.map((s) => s.paid))].filter((v) => v > 0).sort((a, b) => a - b)
  const order = [...h.seats.slice(1), h.seats[0]]
  const parts: { total: number; eligible: Seat[]; refund: boolean }[] = []
  let last = 0
  for (const level of levels) {
    const payers = h.seats.filter((s) => s.paid >= level)
    const total = (level - last) * payers.length
    last = level
    const refund = payers.length === 1
    const eligible = refund ? payers : order.filter((s) => !s.fold && s.paid >= level)
    check(eligible.length, "No eligible winner.")
    const prev = parts[parts.length - 1]
    if (
      prev &&
      !refund &&
      prev.eligible.length === eligible.length &&
      prev.eligible.every((s, i) => s === eligible[i])
    )
      prev.total += total
    else parts.push({ total, eligible, refund })
  }
  return parts
}
function record(r: Room, msg: string) {
  r.ledger.unshift("#" + r.num + " · " + msg)
  r.ledger.length = Math.min(r.ledger.length, 250)
  log(r, msg)
}
function finishPending(r: Room) {
  for (const p of r.players) {
    if (p.queued !== null) {
      record(r, "Stack · " + p.name + " · " + money(p.stack) + " to " + money(p.queued))
      p.stack = p.queued
      p.queued = null
    }
    if (p.kicking) {
      p.gone = true
      p.kicking = false
      log(r, p.name + " removed after the hand.")
    }
  }
}
function sideGames(r: Room, h: Hand) {
  const winners = h.seats.filter((s) => s.prize)
  const opts = h.options
  const pay = (a: Player, b: Player, n: number, which: string) => {
    n = Math.min(n, a.stack)
    if (n > 0) {
      a.stack -= n
      b.stack += n
      a.net -= n
      b.net += n
      record(r, which + " · " + a.name + " paid " + b.name + " " + money(n))
    }
  }
  if (opts.seven && opts.game === games[0] && winners.length === 1) {
    const s = winners[0],
      [a, b] = s.cards
    if (
      Math.floor(a / 13) !== Math.floor(b / 13) &&
      Math.min(a % 13, b % 13) === 0 &&
      Math.max(a % 13, b % 13) === 5
    ) {
      s.locked = true
      s.shown.fill(true)
      for (const q of h.seats) if (q !== s) pay(get(r, q), get(r, s), opts.seven, "7–2")
    }
  }
  if (opts.stand) {
    if (!r.entrants.length || r.entrants.some((id) => !h.seats.some((q) => q.id === id))) {
      r.entrants = h.seats.map((s) => s.id)
      r.standing = [...r.entrants]
    }
    if (winners.length === 1 && r.standing.includes(winners[0].id)) {
      r.standing = r.standing.filter((id) => id !== winners[0].id)
      log(r, get(r, winners[0]).name + " sat down in Stand Up.")
    }
    if (r.standing.length === 1) {
      const loser = r.players.find((p) => r.standing[0] === p.id)!
      const others = r.entrants.filter((x) => x !== loser.id)
      const per = Math.min(opts.stand, Math.floor(loser.stack / others.length))
      for (const id of others)
        pay(
          loser,
          r.players.find((p) => p.id === id)!,
          per,
          "Stand Up",
        )
      r.entrants = []
      r.standing = []
    }
  }
  if (!r.next.stand) {
    r.standing = []
    r.entrants = []
  }
}
function showdown(h: Hand, parts: ReturnType<typeof pots>, scores: Map<Seat, number>[]) {
  const start = h.aggressor ? h.seats.findIndex((s) => s.id === h.aggressor) : 1
  const order = [...h.seats.slice(start), ...h.seats.slice(0, start)]
  const reveal = (s: Seat) => {
    if (!h.order.includes(s.id)) h.order.push(s.id)
    s.locked = true
    s.shown.fill(true)
  }
  const base = h.bomb && h.options.double ? 2 : 1
  // Settle the last side pot first. A later hand may muck once it is beaten on every relevant board.
  for (let idx = parts.length - 1; idx >= 0; idx--) {
    const part = parts[idx]
    if (part.refund || part.eligible.length < 2) continue
    const shown = part.eligible.filter((s) => s.shown.every(Boolean))
    for (const s of order) {
      if (!part.eligible.includes(s) || shown.includes(s)) continue
      if (
        scores
          .slice(0, base * (h.choices[idx] || 1))
          .some((board) => shown.every((o) => board.get(o)! <= board.get(s)!))
      ) {
        reveal(s)
        shown.push(s)
      }
    }
  }
  if (h.seats.filter((s) => !s.fold).length > 1)
    for (const s of order)
      if (s.prize) {
        if (!s.shown.every(Boolean)) reveal(s)
        s.locked = true
      }
}
function rabbitHunt(r: Room) {
  const h = r.hand
  if (!h || !r.next.rabbit || h.phase !== "done" || h.street >= 3 || h.rabbit) return
  const start = h.boards[0].length
  const count = h.boards.length
  if (h.deck.length < (5 - start) * count) return
  const boards = h.boards.map((b) => b.slice())
  let cursor = 0
  while (boards[0].length < 5) {
    for (const board of boards) {
      const n = board.length === 0 ? 3 : 1
      board.push(...h.deck.slice(cursor, cursor + n))
      cursor += n
    }
  }
  h.boards = boards
  h.rabbit = true
  const line =
    "Rabbit hunt · " +
    boards
      .map(
        (b, i) =>
          (count > 1 ? "Board " + (i + 1) + " · " : "") +
          b
            .slice(start)
            .map((c) => "23456789TJQKA"[c % 13] + "♠♥♦♣"[Math.floor(c / 13)])
            .join(" "),
      )
      .join(" / ")
  if (r.history.length) r.history[0] += "\n" + line
  log(r, line)
}
export function settle(r: Room) {
  const h = r.hand!
  const live = h.seats.filter((s) => !s.fold)
  const scores = h.boards.map(
    (b) => new Map(live.map((s) => [s, live.length > 1 ? best(s.cards, b) : 0])),
  )
  const parts = pots(h)
  for (const [idx, { total, eligible, refund }] of parts.entries()) {
    if (refund) {
      eligible[0].refund += total
      continue
    }
    const n =
      eligible.length === 1 ? 1 : (h.choices[idx] || 1) * (h.bomb && h.options.double ? 2 : 1)
    for (let i = 0; i < n; i++) {
      const winScore = Math.max(...eligible.map((s) => scores[i].get(s)!))
      const winners = eligible.filter((s) => scores[i].get(s) === winScore)
      const share = Math.floor(total / n) + (i < total % n ? 1 : 0)
      const parts: string[] = []
      winners.forEach((s, j) => {
        const award = Math.floor(share / winners.length) + (j < share % winners.length ? 1 : 0)
        if (!award) return
        s.prize += award
        parts.push(get(r, s).name + " +" + money(award))
      })
      if (parts.length)
        h.summary.push(
          (idx ? "Side " + idx : "Main") +
            (n > 1 ? " · Board " + (i + 1) : "") +
            " · " +
            parts.join(", "),
        )
    }
  }
  showdown(h, parts, scores)
  for (const s of h.seats) {
    const p = get(r, s)
    p.stack += s.prize + s.refund
    p.net += s.prize + s.refund - s.paid
    p.hands++
    if (s.prize) p.won++
    if (!h.bomb) {
      p.normal++
      if (s.voluntary) p.vol++
    }
    if (s.refund) log(r, p.name + " · " + money(s.refund) + " returned")
  }
  sideGames(r, h)
  check(h.seats.reduce((n, s) => n + get(r, s).stack, 0) === h.before, "Chip totals disagree.")
  r.completed++
  h.phase = "done"
  h.actor = -1
  h.until = 0
  r.pause = ""
  for (const id of h.order)
    log(r, r.players.find((p) => p.id === id)!.name + " showed at showdown.")
  for (const item of h.summary) log(r, item)
  const face = (cards: number[]) =>
    cards.map((c) => "23456789TJQKA"[c % 13] + "♠♥♦♣"[Math.floor(c / 13)]).join(" ")
  r.history.unshift(
    "#" +
      h.num +
      " · " +
      h.options.game +
      " · " +
      h.boards.map(face).join(" / ") +
      "\n" +
      h.seats
        .map(
          (s) =>
            get(r, s).name +
            " " +
            (s.shown.every(Boolean) ? face(s.cards) : s.fold ? "folded" : "mucked") +
            " · " +
            money(s.paid - s.refund) +
            " in",
        )
        .join("\n") +
      "\n" +
      h.summary.join("\n"),
  )
  r.history.length = Math.min(100, r.history.length)
  rabbitHunt(r)
  finishPending(r)
  r.auto = funded(r).length >= 2 ? Date.now() + 5000 : 0
}
function run(r: Room, times: number, choices?: number[]) {
  const h = r.hand!
  check(h.phase === "run")
  const list = pots(h).filter((p) => !p.refund)
  const selected = list.map((p, i) => (p.eligible.length === 1 ? 1 : (choices?.[i] ?? times)))
  check(
    selected.every((x) => x === 1 || x === 2),
    "Choose how often to run each pot.",
  )
  h.choices = selected
  h.runs = Math.max(...selected)
  if (h.runs === 2) h.boards.push(...h.boards.map((b) => b.slice()))
  while (h.street < 3) street(h)
  check(h.boards.every((b) => b.length === 5))
  log(r, "Runouts · " + selected.join(" / "))
  settle(r)
}
function pause(r: Room, why: string) {
  const now = Date.now()
  r.remaining = Math.max(0, (r.hand?.until || r.auto) - now)
  if (r.hand) r.hand.until = 0
  r.auto = 0
  r.pause = why
  log(r, why)
}
function resume(r: Room) {
  const h = r.hand
  if (h?.phase === "play" && r.next.timer)
    h.until = Date.now() + (r.remaining || r.next.timer * 1000)
  if (h?.phase === "done" && funded(r).length >= 2) r.auto = Date.now() + (r.remaining || 5000)
  r.pause = ""
  r.remaining = 0
  log(r, "Table resumed.")
}
export function tick(r: Room, key: string) {
  const h = r.hand,
    now = Date.now(),
    host = key === r.players[0].key
  let changed = false
  const away = now - r.hostSeen > 16000
  if (host && now - r.hostSeen > 4500) {
    r.hostSeen = now
    changed = true
  }
  if (!host && away && h && !r.pause) {
    pause(r, "Host disconnected")
    return true
  }
  if (host && r.pause === "Host disconnected") {
    resume(r)
    return true
  }
  if (r.pause) return changed
  if (host && away && h) {
    if (h.until) h.until = now + r.next.timer * 1000
    if (r.auto) r.auto = now + 5000
    return true
  }
  if (h?.until && h.phase === "play" && now >= h.until) {
    pause(r, "Turn expired")
    return true
  }
  if (r.auto && now >= r.auto) {
    r.auto = 0
    if (funded(r).length >= 2) deal(r)
    return true
  }
  return changed
}
function voidHand(r: Room) {
  const h = r.hand!
  check(h && h.phase !== "done")
  for (const s of h.seats) get(r, s).stack += s.paid
  log(r, "Hand #" + h.num + " voided by host · all bets refunded.")
  r.pause = ""
  r.auto = 0
  r.button = h.lastButton
  r.progress = h.rotationBefore
  finishPending(r)
  r.hand = null
}
export type Command = {
  type: string
  key: string
  code: string
  name: string
  config: Config
  id: string
  stacks: Record<string, number>
  num: number
  seq: number
  kind: string
  target: number
  index: number
  rev: number
  position: number
  avatar: number
  text: string
  choices: number[]
  version: number
  felt?: number
  deckStyle?: number
  owner?: string
}
export function member(r: Room, key: string) {
  check(!r.closed, "This table has closed.")
  const p = r.players.find((p) => p.key === key)
  check(p && !p.gone, "You’re no longer seated at this table.")
  return p
}
export function available(r: Room) {
  const cap = capacity(r.next)
  const seated = people(r)
  if (seated.length >= cap) return []
  const occupied = new Set(seated.map((p) => p.position))
  // A departed player can still have cards and chips in the current hand.
  if (r.hand && r.hand.phase !== "done") {
    for (const seat of r.hand.seats) occupied.add(get(r, seat).position)
  }
  return Array.from({ length: cap }, (_, i) => i).filter((i) => !occupied.has(i))
}
export function change(r: Room, b: Command) {
  command(r, b)
  if (r.hand?.phase === "done" && !r.pause && !r.closed) {
    if (funded(r).length < 2) r.auto = 0
    else if (!r.auto) r.auto = Date.now() + 5000
  }
}
function command(r: Room, b: Command) {
  const h = r.hand,
    live = h && h.phase !== "done"
  if (b.type === "join") {
    if (r.players.some((p) => p.key === b.key)) {
      member(r, b.key)
      return
    }
    const open = available(r)
    check(open.length, "This table is full.")
    const p = player(b.key, b.name)
    p.position = b.position ?? open[0]
    p.avatar = amount(b.avatar ?? 0, 0, 8)
    check(open.includes(p.position), "That seat is taken. Pick another.")
    check(
      !people(r).some((x) => x.name.toLowerCase() === p.name.toLowerCase()),
      "That name is already seated.",
    )
    r.players.push(p)
    log(r, p.name + " joined.")
    return
  }
  const p = member(r, b.key)
  const seat = h?.seats.find((s) => s.id === p.id)
  if (b.type === "avatar") {
    p.avatar = amount(b.avatar, 0, 8)
    return
  }
  if (b.type === "chat") {
    check(
      typeof b.text === "string" && b.text.trim().length > 0 && b.text.length <= 240,
      "Keep messages under 240 characters.",
    )
    r.chat.push({ name: p.name, text: b.text.trim(), at: Date.now() })
    if (r.chat.length > 100) r.chat.shift()
    return
  }
  if (b.type === "rabbit") {
    check(
      r.next.rabbit && h?.phase === "done" && h.street < 3 && b.num === h.num,
      "Rabbit hunt requires a hand that ended before the river.",
    )
    rabbitHunt(r)
    return
  }
  if (b.type === "act") {
    check(!r.pause, "The table is paused.")
    check(
      h && h.phase === "play" && h.seats[h.actor] === seat && b.num === h.num && b.seq === h.seq,
      "The turn has changed.",
    )
    action(r, b.kind, b.target)
    return
  }
  if (b.type === "show" || b.type === "hide") {
    check(h && seat && b.num === h.num, "These cards aren’t in play.")
    amount(b.index, -1, seat.cards.length - 1)
    const visible = b.type === "show"
    check(visible || !seat.locked, "Required reveals stay visible.")
    if (b.index === -1) seat.shown.fill(visible)
    else seat.shown[b.index] = visible
    log(
      r,
      p.name + (visible ? " showed " : " hid ") + (b.index === -1 ? "their cards." : "a card."),
    )
    return
  }
  if (b.type === "sit") {
    p.sit = !p.sit
    log(r, p.name + (p.sit ? " will sit out." : " is back."))
    return
  }
  const host = p === r.players[0]
  check(host || b.type === "leave", "Only the host can do that.")
  if (b.type === "kick" || b.type === "leave") {
    const target = b.type === "leave" ? p : people(r).find((x) => x.id === b.id)
    check(target && target !== r.players[0], "The host must end the table or transfer hosting.")
    if (b.type === "kick" && live && b.kind !== "now" && h.seats.some((s) => s.id === target.id)) {
      target.kicking = !target.kicking
      log(r, target.name + (target.kicking ? " will be removed after the hand." : " will stay."))
      return
    }
    target.gone = true
    log(r, target.name + (b.type === "leave" ? " left." : " was removed by the host."))
    if (h && h.actor >= 0 && h.seats[h.actor].id === target.id) {
      if (r.pause === "Turn expired") r.pause = ""
      action(r, legal(r).call ? "fold" : "check", 0)
    }
    return
  }
  if (b.type === "stacks") {
    check(b.stacks && typeof b.stacks === "object")
    for (const [id, n] of Object.entries(b.stacks)) {
      const q = people(r).find((x) => x.id === id)
      check(q, "Player left the table.")
      amount(n, 0)
      if (live && h.seats.some((s) => s.id === id)) {
        q.queued = n
        log(r, "Host queued " + money(n) + " for " + q.name + " after this hand.")
        continue
      }
      if (q.stack !== n)
        record(r, "Host set " + q.name + " · " + money(q.stack) + " to " + money(n))
      q.stack = n
    }
    return
  }
  if (b.type === "appearance") {
    const felt = amount(b.felt!, 0, felts.length - 1)
    const deckStyle = amount(b.deckStyle!, 0, decks.length - 1)
    r.felt = felt
    r.deckStyle = deckStyle
    return
  }
  if (b.type === "config") {
    const opts = config(b.config)
    if (
      opts.orbit !== r.next.orbit ||
      opts.game !== r.next.game ||
      opts.every !== r.next.every ||
      String(opts.mix) !== String(r.next.mix)
    )
      r.progress = 0
    if (!opts.stand && !live) {
      r.entrants = []
      r.standing = []
    }
    if (h && h.phase === "play" && !r.pause && r.next.timer !== opts.timer)
      h.until = opts.timer ? Date.now() + opts.timer * 1000 : 0
    r.next = opts
    rabbitHunt(r)
    log(r, "Table updated · " + opts.game + " · " + money(opts.sb) + " / " + money(opts.bb))
    return
  }
  if (b.type === "pause") {
    if (r.pause) resume(r)
    else pause(r, "Paused by host")
    return
  }
  if (b.type === "timeout") {
    check(h && r.pause === "Turn expired" && h.seq === b.seq && h.num === b.num)
    r.pause = ""
    action(r, legal(r).call ? "fold" : "check", 0)
    return
  }
  if (b.type === "deal") {
    check(!r.pause, "Resume the table first.")
    check(b.num === r.num, "The table has changed.")
    deal(r)
    return
  }
  if (b.type === "close") {
    if (live) voidHand(r)
    r.closed = true
    return
  }
  check(h && b.num === h.num, "The hand has changed.")
  if (b.type === "void") {
    voidHand(r)
    return
  }
  if (b.type === "run") {
    check(!r.pause)
    run(r, b.target, b.choices)
    return
  }
  throw new Invalid("Unknown command.")
}
export function view(r: Room, key: string, rev: number) {
  return tableView(r, member(r, key), rev)
}
export function watch(r: Room, rev: number, knownRev?: number) {
  check(!r.closed, "This table has closed.")
  if (knownRev === rev) return { same: true, now: Date.now() }
  return tableView(r, null, rev)
}
function tableView(r: Room, p: Player | null, rev: number) {
  const h = r.hand
  const hand = h && {
    portions: pots(h)
      .filter((t) => !t.refund)
      .map((t) => ({ amount: t.total, ids: t.eligible.map((s) => s.id) })),
    choices: h.choices,
    order: h.order,
    runStart: h.runStart,
    rabbit: h.rabbit,
    sound: h.sound,
    num: h.num,
    opts: h.options,
    phase: h.phase,
    runs: h.runs,
    bomb: h.bomb,
    boards: h.boards,
    street: h.street,
    actor: h.seats[h.actor]?.id ?? "",
    until: h.until,
    seq: h.seq,
    pot: pot(h) - h.seats.reduce((a, s) => a + s.refund, 0),
    summary: h.summary,
    legal: p && !r.pause && h.seats[h.actor]?.id === p.id ? legal(r) : null,
    seats: h.seats.map((s) => ({
      id: s.id,
      bet: s.bet,
      paid: s.paid,
      fold: s.fold,
      label: s.label,
      prize: s.prize,
      shown: s.shown,
      locked: !!s.locked,
      cards: s.cards.map((c, i) => (s.id === p?.id || s.shown[i] ? c : -1)),
      descriptions:
        s.id === p?.id
          ? h.boards.map((board) =>
              describe(s.cards, h.rabbit ? board.slice(0, [0, 3, 4, 5][h.street]) : board),
            )
          : [],
    })),
  }
  const host = p === r.players[0]
  return {
    rev,
    felt: r.felt ?? 0,
    deckStyle: r.deckStyle ?? 0,
    auto: r.auto,
    pause: r.pause,
    standing: r.standing,
    chat: p ? r.chat : [],
    history: p ? r.history : [],
    ledger: p ? r.ledger : [],
    log: p ? r.log : [],
    code: r.code,
    next: r.next,
    button: r.button,
    hand,
    num: r.num,
    completed: r.completed,
    host: r.players[0].id,
    me: p?.id ?? "",
    spectator: p === null,
    openPositions: available(r),
    now: Date.now(),
    funded: funded(r).length,
    netLedger: p ? r.players.map(({ id, name, net, gone }) => ({ id, name, net, gone })) : [],
    players: r.players
      .filter((q) => host || !q.gone || h?.seats.some((s) => s.id === q.id))
      .map((q) => {
        const { id, name, stack, sit, gone, position, avatar, hands, won, net, vol, normal } = q
        return {
          id,
          name,
          stack,
          sit,
          gone,
          position,
          avatar,
          queued: p ? q.queued : null,
          kicking: p ? q.kicking : false,
          stats: host || p === q ? { hands, won, net, vol, normal } : null,
        }
      }),
  }
}
export type State = ReturnType<typeof view> & { idleUntil?: number }
