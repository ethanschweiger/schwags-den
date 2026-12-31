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
function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message)
}
export const pip = (card: number) => (card % 13 === 12 ? 11 : Math.min(10, (card % 13) + 2))
export function total(cards: number[]) {
  let points = 0,
    softAces = 0
  for (const card of cards) {
    points += pip(card)
    if (pip(card) === 11) softAces++
  }
  while (points > 21 && softAces > 0) {
    points -= 10
    softAces--
  }
  return points
}
const natural = (playerHand: Hand) =>
  !playerHand.split && playerHand.cards.length === 2 && total(playerHand.cards) === 21
const hand = (bet: number, cards: number[], split = false): Hand => ({
  bet,
  cards,
  split,
  done: total(cards) >= 21,
  result: "",
  net: 0,
})
function draw(table: BJ) {
  const card = table.shoe.pop()
  ensure(card !== undefined, "No cards left.")
  return card
}
function settle(table: BJ) {
  const dealer = total(table.house),
    dealerBlackjack = table.house.length === 2 && dealer === 21
  table.phase = "result"
  table.turn = ""
  table.shoe = []
  let net = 0
  for (const player of table.seats)
    for (const playerHand of player.hands) {
      const points = total(playerHand.cards)
      playerHand.done = true
      playerHand.net =
        points > 21
          ? -playerHand.bet
          : dealerBlackjack
            ? natural(playerHand)
              ? 0
              : -playerHand.bet
            : natural(playerHand)
              ? playerHand.bet * 1.5
              : dealer > 21 || points > dealer
                ? playerHand.bet
                : points === dealer
                  ? 0
                  : -playerHand.bet
      playerHand.result =
        points > 21
          ? "Bust"
          : !playerHand.net
            ? "Push"
            : playerHand.net < 0
              ? "Lost"
              : natural(playerHand)
                ? "Blackjack"
                : "Won"
      player.chips += playerHand.bet + playerHand.net
      net += playerHand.net
    }
  table.houseNet = -net
}
function advance(table: BJ) {
  for (const player of table.seats) {
    const i = player.hands.findIndex((playerHand) => !playerHand.done)
    if (i >= 0) {
      table.turn = player.id
      table.index = i
      return
    }
  }
  table.turn = ""
  if (
    total(table.house) >= 17 ||
    !table.seats.some((player) =>
      player.hands.some((playerHand) => !natural(playerHand) && total(playerHand.cards) <= 21),
    )
  )
    settle(table)
  else table.phase = "dealer"
}
function reset(table: BJ, refund = false) {
  if (refund)
    for (const player of table.seats)
      for (const playerHand of player.hands) player.chips += playerHand.bet
  for (const player of table.seats) {
    player.hands = []
    player.bet = 0
  }
  table.house = []
  table.shoe = []
  table.turn = ""
  table.index = 0
  table.houseNet = 0
  table.phase = "bets"
}
function find(table: BJ, key: string) {
  return table.dealer?.key === key ? table.dealer : table.seats.find((seat) => seat.key === key)
}
export function bjChange(table: BJ, action: BJAction, now = Date.now()) {
  const player = find(table, action.key),
    open = table.phase === "bets" || table.phase === "result"
  if (action.type === "sync") {
    let updated = false
    if (player && now - player.seen > 10000) {
      player.seen = now
      updated = true
    }
    if (table.dealer && now - table.dealer.seen > 90000) {
      reset(table, !open)
      table.dealer = null
      updated = true
    }
    if (table.phase === "bets" || table.phase === "result") {
      const keep = table.seats.filter((seat) => now - seat.seen < 180000)
      if (keep.length !== table.seats.length) {
        table.seats = keep
        updated = true
      }
    }
    return updated
  }
  if (action.type === "player" || action.type === "dealer") {
    ensure(!player, "You already have a seat.")
    const name = typeof action.name === "string" ? action.name.trim() : ""
    ensure(name && name.length <= 18, "Enter a name up to 18 characters.")
    ensure(
      ![table.dealer, ...table.seats].some(
        (seat) => seat?.name.toLowerCase() === name.toLowerCase(),
      ),
      "Name already taken.",
    )
    const seat = {
      id: crypto.randomUUID(),
      name,
      key: action.key,
      chips: 10000,
      bet: 0,
      hands: [],
      seen: now,
    }
    if (action.type === "dealer") {
      ensure(!table.dealer, "Dealer spot taken.")
      table.dealer = seat
    } else {
      ensure(table.seats.length < 6, "All six player seats are full.")
      table.seats.push(seat)
    }
    return true
  }
  ensure(player, "Choose a seat first.")
  player.seen = now
  if (action.type === "keep") return true
  const dealer = player === table.dealer
  if (action.type === "leave") {
    ensure(open || (!dealer && !player.hands.length), "Finish the round before leaving.")
    if (dealer) {
      table.dealer = null
      reset(table)
    } else table.seats = table.seats.filter((seat) => seat !== player)
  } else if (action.type === "bet") {
    const bet = action.amount ?? -1
    // A two-cent increment keeps the 3:2 payout exact in integer cents.
    ensure(
      !dealer &&
        table.phase === "bets" &&
        Number.isSafeInteger(bet) &&
        bet >= 0 &&
        bet % 2 === 0 &&
        bet <= player.chips,
      "Choose a bet within your stack in 0.02 increments.",
    )
    player.bet = bet
  } else if (action.type === "deal") {
    ensure(
      dealer && table.phase === "bets" && table.seats.some((seat) => seat.bet),
      "Wait for at least one bet.",
    )
    table.round++
    table.phase = "players"
    table.shoe = Array.from({ length: 312 }, (_, i) => i % 52)
    for (let i = 311; i > 0; i--) {
      const j = randomIndex(i + 1)
      ;[table.shoe[i], table.shoe[j]] = [table.shoe[j], table.shoe[i]]
    }
    const players = table.seats.filter((seat) => seat.bet)
    for (const seat of players) {
      seat.chips -= seat.bet
      seat.hands = [hand(seat.bet, [draw(table)])]
      seat.bet = 0
    }
    table.house = [draw(table)]
    for (const seat of players) {
      const playerHand = seat.hands[0]
      playerHand.cards.push(draw(table))
      playerHand.done = natural(playerHand)
    }
    table.house.push(draw(table))
    if (total(table.house) === 21) settle(table)
    else advance(table)
  } else if (action.type === "next") {
    ensure(dealer && table.phase === "result", "Only the dealer can start the next round.")
    reset(table)
  } else if (action.type === "draw") {
    ensure(dealer && table.phase === "dealer", "Wait for the dealer's turn.")
    table.house.push(draw(table))
    advance(table)
  } else if (action.type === "stack") {
    const seat = table.seats.find((candidate) => candidate.id === action.id),
      chips = action.amount ?? -1
    ensure(
      open && dealer && seat && Number.isSafeInteger(chips) && chips >= 0 && chips <= 100000000,
      "Check the player and amount.",
    )
    seat.chips = chips
    seat.bet = 0
  } else if (action.type === "skip") {
    const seat = table.seats.find((candidate) => candidate.id === table.turn)
    ensure(dealer && seat && now - seat.seen > 35000, "Player is still connected.")
    seat.hands.forEach((playerHand) => (playerHand.done = true))
    advance(table)
  } else {
    ensure(table.phase === "players" && player.id === table.turn, "Wait for your turn.")
    const playerHand = player.hands[table.index]
    if (action.type === "stand") playerHand.done = true
    else if (action.type === "hit") {
      playerHand.cards.push(draw(table))
      playerHand.done = total(playerHand.cards) >= 21
    } else if (action.type === "double") {
      ensure(playerHand.cards.length === 2 && player.chips >= playerHand.bet, "Cannot double.")
      player.chips -= playerHand.bet
      playerHand.bet *= 2
      playerHand.cards.push(draw(table))
      playerHand.done = true
    } else if (action.type === "split") {
      const [firstCard, secondCard] = playerHand.cards
      ensure(
        !playerHand.split &&
          playerHand.cards.length === 2 &&
          pip(firstCard) === pip(secondCard) &&
          player.chips >= playerHand.bet,
        "Cannot split.",
      )
      player.chips -= playerHand.bet
      player.hands = [
        hand(playerHand.bet, [firstCard, draw(table)], true),
        hand(playerHand.bet, [secondCard, draw(table)], true),
      ]
      if (pip(firstCard) === 11) player.hands.forEach((splitHand) => (splitHand.done = true))
    } else throw Error("Unknown action.")
    advance(table)
  }
  return true
}
export function bjView(table: BJ, key: string, rev: number) {
  const seat = ({ key: _, seen, ...publicFields }: Seat) => ({
    ...publicFields,
    away: Date.now() - seen > 35000,
  })
  return {
    rev,
    me: find(table, key)?.id,
    round: table.round,
    phase: table.phase,
    dealer: table.dealer && seat(table.dealer),
    seats: table.seats.map(seat),
    turn: table.turn,
    index: table.index,
    house: table.house.map((card, i) => (table.phase === "players" && i === 1 ? -1 : card)),
    houseNet: table.houseNet,
  }
}
export type BJView = ReturnType<typeof bjView> & {
  now?: number
  idleUntil?: number
  cleared?: boolean
}
