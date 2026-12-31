import { randomIndex, shuffle } from "../cards.ts"
import { bombHand, capacity, count, money, roundNames, games } from "../shared.ts"
import { type Room, type Seat, get, check, type Hand, log, pot, amount, Invalid } from "./model.ts"
import { settle, pots } from "./settlement.ts"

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

export function deal(r: Room) {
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

export function action(r: Room, kind: string, target: number) {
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

export function run(r: Room, times: number, choices?: number[]) {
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
