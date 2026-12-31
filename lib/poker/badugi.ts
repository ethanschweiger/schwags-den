import { randomIndex } from "../cards.ts"
import { type Hand, type Seat, check } from "./model.ts"

// A low card can block two others by matching one rank and another suit.
// Try all 15 nonempty subsets instead of greedily keeping the lowest card.
export function badugi(cards: number[]) {
  let score = -1
  let best: number[] = []
  for (let mask = 1; mask < 16; mask++) {
    const subset = cards.filter((_, index) => mask & (1 << index))
    if (subset.length < best.length) continue
    const ranks = subset.map((card) => ((card % 13) + 1) % 13)
    if (
      new Set(ranks).size !== subset.length ||
      new Set(subset.map((card) => Math.floor(card / 13))).size !== subset.length
    )
      continue
    ranks.sort((a, b) => b - a)
    // A longer hand always wins. Invert each ace-low digit for the
    // high-score-wins comparison shared by payouts and showdown.
    const value = ranks.reduce((total, rank) => total * 14 + 13 - rank, 0)
    if (value > score) {
      score = value
      best = ranks
    }
  }
  const name = best.length === 4 ? "Badugi" : best.length + "-card low"
  return { score, description: name + " · " + best.map((rank) => "A23456789TJQK"[rank]).join("-") }
}

export function exchange(hand: Hand, seat: Seat, choices: number[]) {
  const piles = hand.discards
  check(hand.phase === "draw" && piles, "Not a draw turn.")
  check(
    Array.isArray(choices) &&
      choices.length <= 4 &&
      choices.every((index) => Number.isInteger(index) && index >= 0 && index < 4) &&
      new Set(choices).size === choices.length,
    "Choose up to four different cards.",
  )
  // With at most six seats, even a full redraw fits in the 28 cards outside
  // live hands at the start of the round. Never recycle this round's discards.
  for (const index of choices) {
    piles.current.push(seat.cards[index])
    if (!hand.deck.length) {
      check(piles.previous.length, "No replacement cards available.")
      const pick = randomIndex(piles.previous.length)
      hand.deck.push(...piles.previous.splice(pick, 1))
    }
    seat.cards[index] = hand.deck.pop()!
    seat.shown[index] = false
  }
  seat.label = choices.length ? "Drew " + choices.length : "Stand pat"
  hand.sound = choices.length ? "deal" : "check"
}
