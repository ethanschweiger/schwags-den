import { type Config, games, drawGame, money, capacity } from "../shared.ts"

export class Invalid extends Error {}

export function check(ok: unknown, msg = "Invalid request."): asserts ok {
  if (!ok) throw new Invalid(msg)
}

export function amount(value: number, minimum = 1, maximum = 10000000000) {
  check(
    Number.isSafeInteger(value) && value >= minimum && value <= maximum,
    "Check the chip amount or timer range.",
  )
  return value
}

export function config(options: Config): Config {
  check(
    options &&
      games.includes(options.game) &&
      Array.isArray(options.mix) &&
      options.mix.length <= games.length &&
      options.mix.every((game) => games.includes(game)),
  )
  check(options.bb >= options.sb, "Big blind must be at least the small blind.")
  const mix = Array.from(new Set(options.mix))
  check(
    !mix.length || (mix.length >= 2 && mix.includes(options.game)),
    "Select at least two games, including the current game.",
  )
  return {
    game: options.game,
    sb: amount(options.sb),
    bb: amount(options.bb),
    timer: options.timer === 0 ? 0 : amount(options.timer, 5, 600),
    mix,
    every: amount(options.every, 1, 100),
    bomb: options.bomb === true,
    ...(options.skipBomb === true && { skipBomb: true }),
    double: options.double === true,
    ante: amount(options.ante),
    bombEvery: amount(options.bombEvery, 0, 100),
    orbit: !!options.orbit,
    bombGame:
      options.bombGame && !drawGame(options.bombGame) && games.includes(options.bombGame)
        ? options.bombGame
        : "",
    rabbit: !!options.rabbit,
    seven: amount(options.seven ?? 0, 0),
    stand: amount(options.stand ?? 0, 0),
    forced: amount(options.forced ?? 0, 0),
    straddle: !!options.straddle,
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
  discarded?: number[]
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
  phase: "play" | "draw" | "run" | "done"
  discards?: { current: number[]; previous: number[] }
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

export function log(room: Room, message: string) {
  room.log.unshift(message)
  room.log.length = Math.min(180, room.log.length)
}

export function create(code: string, key: string, name: string, opts: Config): Room {
  const host = player(key, name)
  return {
    code,
    players: [host],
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
    log: [host.name + " opened the table."],
    closed: false,
  }
}

export const people = (room: Room) => room.players.filter((player) => !player.gone)

export const get = (room: Room, seat: Seat) => room.players.find((player) => player.id === seat.id)!

export const pot = (hand: Hand) => hand.seats.reduce((sum, seat) => sum + seat.paid, 0)

export const funded = (room: Room) =>
  people(room).filter((player) => player.stack > 0 && !player.sit)

export function record(room: Room, msg: string) {
  room.ledger.unshift("#" + room.num + " · " + msg)
  room.ledger.length = Math.min(room.ledger.length, 250)
  log(room, msg)
}

export function finishPending(room: Room) {
  for (const player of room.players) {
    if (player.queued !== null) {
      record(
        room,
        "Stack · " + player.name + " · " + money(player.stack) + " to " + money(player.queued),
      )
      player.stack = player.queued
      player.queued = null
    }
    if (player.kicking) {
      player.gone = true
      player.kicking = false
      log(room, player.name + " removed after the hand.")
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

export function member(room: Room, key: string) {
  check(!room.closed, "This table has closed.")
  const player = room.players.find((player) => player.key === key)
  check(player && !player.gone, "You’re no longer seated at this table.")
  return player
}

export function available(room: Room) {
  const cap = capacity(room.next)
  const seated = people(room)
  if (seated.length >= cap) return []
  const occupied = new Set(seated.map((player) => player.position))
  // A departed player can still have cards and chips in the current hand.
  if (room.hand && room.hand.phase !== "done") {
    for (const seat of room.hand.seats) occupied.add(get(room, seat).position)
  }
  return Array.from({ length: cap }, (_, i) => i).filter((i) => !occupied.has(i))
}
