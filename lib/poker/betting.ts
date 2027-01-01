import { randomIndex, shuffle } from "../cards.ts"
import { planHand } from "../schedule.ts"
import { drawGame, capacity, count, money, roundNames, games } from "../shared.ts"
import { type Room, type Seat, get, check, type Hand, log, pot, amount, Invalid } from "./model.ts"
import { exchange } from "./draw.ts"
import { settle, pots } from "./settlement.ts"

function ready(room: Room) {
  const sorted = room.players.slice().sort((left, right) => left.position - right.position)
  const pos = sorted.findIndex((player) => player.id === room.button)
  const ring = [...sorted.slice(pos + 1), ...sorted.slice(0, pos + 1)]
  return ring.filter((player) => !player.gone && player.stack > 0 && !player.sit)
}

function transfer(room: Room, seat: Seat, target: number) {
  const player = get(room, seat)
  const contribution = Math.min(player.stack, target - seat.bet)
  check(contribution >= 0)
  player.stack -= contribution
  seat.paid += contribution
  seat.bet += contribution
}

export function deal(room: Room) {
  check(!room.hand || room.hand.phase === "done", "A hand is already in progress.")
  let players = ready(room)
  check(players.length >= 2, "Set stacks for at least two active players.")
  if (!room.button) {
    const start = randomIndex(players.length)
    players = [...players.slice(start), ...players.slice(0, start)]
  }
  const plan = planHand(room.next, {
    completed: room.completed,
    progress: room.progress,
    orbitSize: room.orbitSize,
    funded: players.length,
  })
  const { bomb } = plan
  const options = { ...room.next, game: plan.game, double: plan.double }
  room.auto = 0
  players = players.slice(0, capacity(options))
  room.orbitSize = plan.orbitSize
  const deck = shuffle()
  const seats: Seat[] = players.map((player) => ({
    id: player.id,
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
  const hand: Hand = {
    num: ++room.num,
    options,
    deck,
    seats,
    boards: drawGame(options.game) ? [] : bomb && options.double ? [[], []] : [[]],
    ...(drawGame(options.game) && { discards: { current: [], previous: [] } }),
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
    lastButton: room.button,
    rotationBefore: room.progress,
    before: players.reduce((sum, player) => sum + player.stack, 0),
  }
  room.hand = hand
  room.button = seats[0].id
  room.progress = plan.progress
  room.next.game = plan.nextGame
  room.next.bomb = false
  delete room.next.skipBomb
  log(
    room,
    "Hand #" +
      hand.num +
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
    for (const seat of seats) {
      transfer(room, seat, options.ante)
      seat.bet = 0
    }
    log(room, "Bomb pot · " + money(options.ante) + " each")
    if (drawGame(options.game)) {
      hand.seq++
      return startDraw(room)
    }
    street(hand)
  } else {
    if (options.forced)
      for (const seat of seats) {
        transfer(room, seat, options.forced)
        seat.bet = 0
      }
    const smallBlindIndex = seats.length === 2 ? 0 : 1
    after = smallBlindIndex + 1
    transfer(room, seats[smallBlindIndex], options.sb)
    seats[smallBlindIndex].label = "SB"
    transfer(room, seats[after], options.bb)
    seats[after].label = "BB"
    hand.high = options.bb
    if (
      options.straddle &&
      seats.length > 2 &&
      get(room, seats[3 % seats.length]).stack >= options.bb * 2
    ) {
      after = 3 % seats.length
      transfer(room, seats[after], options.bb * 2)
      seats[after].label = "Straddle"
      hand.high = hand.step = 2 * options.bb
    }
  }
  advance(room, after)
}

function street(hand: Hand) {
  hand.street++
  hand.aggressor = ""
  for (const board of hand.boards) board.push(...hand.deck.splice(0, hand.street === 1 ? 3 : 1))
  for (const seat of hand.seats) {
    seat.last = -1
    seat.bet = 0
    if (!seat.fold) seat.label = ""
  }
  hand.high = 0
  hand.step = hand.options.bb
}

function advance(room: Room, after: number) {
  const hand = room.hand!
  hand.actor = -1
  hand.until = 0
  hand.seq++
  const active = hand.seats.filter((seat) => !seat.fold)
  if (active.length === 1) {
    settle(room)
    return
  }
  const free = active.filter((seat) => get(room, seat).stack > 0)
  if (free.length <= 1) hand.high = Math.max(...active.map((seat) => seat.bet))
  for (let k = 1; k <= hand.seats.length; k++) {
    const i = (after + k) % hand.seats.length
    const seat = hand.seats[i]
    if (!free.includes(seat) || (seat.bet >= hand.high && (seat.last >= 0 || free.length === 1)))
      continue
    hand.actor = i
    hand.until = room.next.timer ? Date.now() + room.next.timer * 1000 : 0
    if (get(room, seat).gone) action(room, seat.bet < hand.high ? "fold" : "check", 0)
    return
  }
  if (hand.street === 3) {
    settle(room)
    return
  }
  if (drawGame(hand.options.game)) return startDraw(room)
  if (free.length <= 1) {
    hand.phase = "run"
    hand.runStart = hand.boards.map((board) => board.slice())
    log(room, "All-in · waiting for the host to choose the runout.")
    return
  }
  street(hand)
  log(room, roundNames[hand.street])
  advance(room, 0)
}

function startDraw(room: Room) {
  const hand = room.hand!
  street(hand)
  hand.phase = "draw"
  log(room, "Draw " + hand.street + " of 3")
  nextDraw(room, 1)
}

// Draw clockwise from left of the button through the button, including all-ins.
// The cursor is one-based so a folded button also ends the round correctly.
function nextDraw(room: Room, cursor: number) {
  const hand = room.hand!
  for (; cursor <= hand.seats.length; cursor++) {
    const index = cursor % hand.seats.length
    const seat = hand.seats[index]
    if (seat.fold) continue
    const player = get(room, seat)
    if (player.gone) {
      exchange(hand, seat, [])
      log(room, player.name + " · " + seat.label)
      continue
    }
    hand.actor = index
    hand.until = room.next.timer ? Date.now() + room.next.timer * 1000 : 0
    return
  }
  const piles = hand.discards!
  piles.previous.push(...piles.current)
  piles.current = []
  hand.phase = "play"
  log(room, "Betting after draw " + hand.street)
  advance(room, 0)
}

export function draw(room: Room, choices: number[]) {
  const hand = room.hand!
  const seat = hand.seats[hand.actor]
  exchange(hand, seat, choices)
  log(room, get(room, seat).name + " · " + seat.label)
  hand.seq++
  nextDraw(room, (hand.actor || hand.seats.length) + 1)
}

export function legal(room: Room) {
  const hand = room.hand!,
    seat = hand.seats[hand.actor],
    player = get(room, seat)
  const due = Math.max(0, hand.high - seat.bet)
  const maxStack = player.stack + seat.bet
  const potTo = hand.high + pot(hand) + due
  const max = hand.options.game === games[0] ? maxStack : Math.min(maxStack, potTo)
  // A small bomb pot can be below the big blind. A full pot opener sets this street’s raise increment.
  const step = !hand.high && hand.options.game !== games[0] ? Math.min(hand.step, potTo) : hand.step
  const min = Math.min(maxStack, hand.high + step)
  const reopen = seat.last < 0 || hand.high - seat.last >= hand.step
  const raise =
    reopen &&
    max >= min &&
    max > hand.high &&
    hand.seats.some(
      (opponent) => !opponent.fold && opponent !== seat && get(room, opponent).stack > 0,
    )
  return {
    call: Math.min(player.stack, due),
    raise,
    step,
    min,
    max,
    high: hand.high,
    potTo,
    allIn: maxStack,
  }
}

export function action(room: Room, kind: string, target: number) {
  const hand = room.hand!,
    seat = hand.seats[hand.actor],
    player = get(room, seat)
  const limits = legal(room)
  if (kind === "fold") {
    seat.fold = true
    seat.label = "Fold"
  } else if (kind === "check" && limits.call === 0) seat.label = "Check"
  else if (kind === "call" && limits.call > 0) {
    transfer(room, seat, hand.high)
    if (!hand.street) seat.voluntary = true
    seat.label = "Call " + money(limits.call)
  } else if (kind === "raise" && limits.raise) {
    amount(target, limits.min, limits.max)
    transfer(room, seat, target)
    if (!hand.street) seat.voluntary = true
    seat.label = (hand.high ? "Raise to " : "Bet ") + money(target)
    hand.aggressor = seat.id
    hand.step = Math.max(limits.step, target - hand.high)
    hand.high = target
  } else throw new Invalid("That action is unavailable.")
  if (player.stack === 0) seat.label = "All-in " + money(seat.bet)
  hand.sound =
    player.stack === 0 ? "allin" : kind === "raise" && seat.label.startsWith("Bet") ? "bet" : kind
  seat.last = hand.high
  log(room, player.name + " · " + seat.label)
  advance(room, hand.actor)
}

export function run(room: Room, times: number, choices?: number[]) {
  const hand = room.hand!
  check(hand.phase === "run")
  const list = pots(hand).filter((portion) => !portion.refund)
  const selected = list.map((portion, i) =>
    portion.eligible.length === 1 ? 1 : (choices?.[i] ?? times),
  )
  check(
    selected.every((timesToRun) => timesToRun === 1 || timesToRun === 2),
    "Choose how often to run each pot.",
  )
  hand.choices = selected
  hand.runs = Math.max(...selected)
  if (hand.runs === 2) hand.boards.push(...hand.boards.map((board) => board.slice()))
  while (hand.street < 3) street(hand)
  check(hand.boards.every((board) => board.length === 5))
  log(room, "Runouts · " + selected.join(" / "))
  settle(room)
}
