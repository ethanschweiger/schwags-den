import { randomIndex } from "./cards.ts"
export type BJAction = {
  key: string
  type: string
  name?: string
  amount?: number
  rev?: number
  id?: string
}
type Hand = {
  cards: number[]
  bet: number
  done: boolean
  split: boolean
  result: string
  net: number
}
type Seat = {
  id: string
  key: string
  name: string
  chips: number
  bet: number
  hands: Hand[]
  seen: number
}
export type BJ = {
  version?: number
  round: number
  phase: "bets" | "players" | "dealer" | "result"
  dealer: Seat | null
  seats: Seat[]
  shoe: number[]
  house: number[]
  turn: string
  index: number
  houseNet: number
}
export const newTable = (): BJ => ({
  round: 0,
  phase: "bets",
  dealer: null,
  seats: [],
  shoe: [],
  house: [],
  turn: "",
  index: 0,
  houseNet: 0,
})
function ensure(v: unknown, m: string): asserts v {
  if (!v) throw Error(m)
}
export const pip = (c: number) => (c % 13 === 12 ? 11 : Math.min(10, (c % 13) + 2))
export function total(cards: number[]) {
  let t = 0,
    a = 0
  for (const c of cards) {
    t += pip(c)
    if (pip(c) === 11) a++
  }
  while (t > 21 && a > 0) {
    t -= 10
    a--
  }
  return t
}
const natural = (h: Hand) => !h.split && h.cards.length === 2 && total(h.cards) === 21
const hand = (bet: number, cards: number[], split = false): Hand => ({
  bet,
  cards,
  split,
  done: total(cards) >= 21,
  result: "",
  net: 0,
})
function draw(t: BJ) {
  const c = t.shoe.pop()
  ensure(c !== undefined, "No cards left.")
  return c
}
function settle(t: BJ) {
  const dealer = total(t.house),
    bj = t.house.length === 2 && dealer === 21
  t.phase = "result"
  t.turn = ""
  t.shoe = []
  let net = 0
  for (const p of t.seats)
    for (const h of p.hands) {
      const n = total(h.cards)
      h.done = true
      h.net =
        n > 21
          ? -h.bet
          : bj
            ? natural(h)
              ? 0
              : -h.bet
            : natural(h)
              ? h.bet * 1.5
              : dealer > 21 || n > dealer
                ? h.bet
                : n === dealer
                  ? 0
                  : -h.bet
      h.result =
        n > 21 ? "Bust" : !h.net ? "Push" : h.net < 0 ? "Lost" : natural(h) ? "Blackjack" : "Won"
      p.chips += h.bet + h.net
      net += h.net
    }
  t.houseNet = -net
}
function advance(t: BJ) {
  for (const p of t.seats) {
    const i = p.hands.findIndex((h) => !h.done)
    if (i >= 0) {
      t.turn = p.id
      t.index = i
      return
    }
  }
  t.turn = ""
  if (
    total(t.house) >= 17 ||
    !t.seats.some((p) => p.hands.some((h) => !natural(h) && total(h.cards) <= 21))
  )
    settle(t)
  else t.phase = "dealer"
}
function reset(t: BJ, refund = false) {
  if (refund) for (const p of t.seats) for (const h of p.hands) p.chips += h.bet
  for (const p of t.seats) {
    p.hands = []
    p.bet = 0
  }
  t.house = []
  t.shoe = []
  t.turn = ""
  t.index = 0
  t.houseNet = 0
  t.phase = "bets"
}
function find(t: BJ, key: string) {
  return t.dealer?.key === key ? t.dealer : t.seats.find((s) => s.key === key)
}
export function bjChange(t: BJ, b: BJAction, now = Date.now()) {
  const p = find(t, b.key),
    open = t.phase === "bets" || t.phase === "result"
  if (b.type === "sync") {
    let updated = false
    if (p && now - p.seen > 10000) {
      p.seen = now
      updated = true
    }
    if (t.dealer && now - t.dealer.seen > 90000) {
      reset(t, !open)
      t.dealer = null
      updated = true
    }
    if (t.phase === "bets" || t.phase === "result") {
      const keep = t.seats.filter((q) => now - q.seen < 180000)
      if (keep.length !== t.seats.length) {
        t.seats = keep
        updated = true
      }
    }
    return updated
  }
  if (b.type === "player" || b.type === "dealer") {
    ensure(!p, "You already have a seat.")
    const name = typeof b.name === "string" ? b.name.trim() : ""
    ensure(name && name.length <= 18, "Enter a name up to 18 characters.")
    ensure(
      ![t.dealer, ...t.seats].some((q) => q?.name.toLowerCase() === name.toLowerCase()),
      "Name already taken.",
    )
    const seat = {
      id: crypto.randomUUID(),
      name,
      key: b.key,
      chips: 10000,
      bet: 0,
      hands: [],
      seen: now,
    }
    if (b.type === "dealer") {
      ensure(!t.dealer, "Dealer spot taken.")
      t.dealer = seat
    } else {
      ensure(t.seats.length < 6, "All six player seats are full.")
      t.seats.push(seat)
    }
    return true
  }
  ensure(p, "Choose a seat first.")
  p.seen = now
  if (b.type === "keep") return true
  const dealer = p === t.dealer
  if (b.type === "leave") {
    ensure(open || (!dealer && !p.hands.length), "Finish the round before leaving.")
    if (dealer) {
      t.dealer = null
      reset(t)
    } else t.seats = t.seats.filter((q) => q !== p)
  } else if (b.type === "bet") {
    const n = b.amount ?? -1
    ensure(
      !dealer &&
        t.phase === "bets" &&
        Number.isSafeInteger(n) &&
        n >= 0 &&
        n % 2 === 0 &&
        n <= p.chips,
      "Choose a bet within your stack in 0.02 increments.",
    )
    p.bet = n
  } else if (b.type === "deal") {
    ensure(dealer && t.phase === "bets" && t.seats.some((q) => q.bet), "Wait for at least one bet.")
    t.round++
    t.phase = "players"
    t.shoe = Array.from({ length: 312 }, (_, i) => i % 52)
    for (let i = 311; i > 0; i--) {
      const j = randomIndex(i + 1)
      ;[t.shoe[i], t.shoe[j]] = [t.shoe[j], t.shoe[i]]
    }
    const players = t.seats.filter((q) => q.bet)
    for (const q of players) {
      q.chips -= q.bet
      q.hands = [hand(q.bet, [draw(t)])]
      q.bet = 0
    }
    t.house = [draw(t)]
    for (const q of players) {
      const h = q.hands[0]
      h.cards.push(draw(t))
      h.done = natural(h)
    }
    t.house.push(draw(t))
    if (total(t.house) === 21) settle(t)
    else advance(t)
  } else if (b.type === "next") {
    ensure(dealer && t.phase === "result", "Only the dealer can start the next round.")
    reset(t)
  } else if (b.type === "draw") {
    ensure(dealer && t.phase === "dealer", "Wait for the dealer's turn.")
    t.house.push(draw(t))
    advance(t)
  } else if (b.type === "stack") {
    const q = t.seats.find((x) => x.id === b.id),
      n = b.amount ?? -1
    ensure(
      open && dealer && q && Number.isSafeInteger(n) && n >= 0 && n <= 100000000,
      "Check the player and amount.",
    )
    q.chips = n
    q.bet = 0
  } else if (b.type === "skip") {
    const q = t.seats.find((x) => x.id === t.turn)
    ensure(dealer && q && now - q.seen > 35000, "Player is still connected.")
    q.hands.forEach((h) => (h.done = true))
    advance(t)
  } else {
    ensure(t.phase === "players" && p.id === t.turn, "Wait for your turn.")
    const h = p.hands[t.index]
    if (b.type === "stand") h.done = true
    else if (b.type === "hit") {
      h.cards.push(draw(t))
      h.done = total(h.cards) >= 21
    } else if (b.type === "double") {
      ensure(h.cards.length === 2 && p.chips >= h.bet, "Cannot double.")
      p.chips -= h.bet
      h.bet *= 2
      h.cards.push(draw(t))
      h.done = true
    } else if (b.type === "split") {
      const [a, c] = h.cards
      ensure(
        !h.split && h.cards.length === 2 && pip(a) === pip(c) && p.chips >= h.bet,
        "Cannot split.",
      )
      p.chips -= h.bet
      p.hands = [hand(h.bet, [a, draw(t)], true), hand(h.bet, [c, draw(t)], true)]
      if (pip(a) === 11) p.hands.forEach((x) => (x.done = true))
    } else throw Error("Unknown action.")
    advance(t)
  }
  return true
}
export function bjView(t: BJ, key: string, rev: number) {
  const seat = ({ key: _, seen, ...s }: Seat) => ({ ...s, away: Date.now() - seen > 35000 })
  return {
    rev,
    me: find(t, key)?.id,
    round: t.round,
    phase: t.phase,
    dealer: t.dealer && seat(t.dealer),
    seats: t.seats.map(seat),
    turn: t.turn,
    index: t.index,
    house: t.house.map((c, i) => (t.phase === "players" && i === 1 ? -1 : c)),
    houseNet: t.houseNet,
  }
}
export type BJView = ReturnType<typeof bjView> & {
  now?: number
  idleUntil?: number
  cleared?: boolean
}
