import { type Config, games, money, capacity } from "../shared.ts"

export class Invalid extends Error {}

export function check(ok: unknown, msg = "Invalid request."): asserts ok {
  if (!ok) throw new Invalid(msg)
}

export function amount(n: number, lo = 1, hi = 10000000000) {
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

export function player(key: string, name: string) {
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

export type Player = ReturnType<typeof player>

export type Seat = {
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

export type Hand = {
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

export function log(r: Room, s: string) {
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

export const people = (r: Room) => r.players.filter((p) => !p.gone)

export const get = (r: Room, s: Seat) => r.players.find((p) => p.id === s.id)!

export const pot = (h: Hand) => h.seats.reduce((n, s) => n + s.paid, 0)

export const funded = (r: Room) => people(r).filter((p) => p.stack > 0 && !p.sit)

export function record(r: Room, msg: string) {
  r.ledger.unshift("#" + r.num + " · " + msg)
  r.ledger.length = Math.min(r.ledger.length, 250)
  log(r, msg)
}

export function finishPending(r: Room) {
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
