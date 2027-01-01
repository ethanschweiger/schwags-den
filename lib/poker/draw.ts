import { deuceToSeven, randomIndex } from "../cards.ts"
import { type Game, tripleDraw } from "../shared.ts"
import { badugi } from "./badugi.ts"
import { type Hand, type Seat, check } from "./model.ts"

export function drawValue(game: Game, cards: number[]) {
  return game === tripleDraw ? deuceToSeven(cards) : badugi(cards)
}

function takeDiscard(pile: number[], excluded: number[]) {
  const available = pile.filter((card) => !excluded.includes(card))
  if (!available.length) return undefined
  const card = available[randomIndex(available.length)]
  pile.splice(pile.indexOf(card), 1)
  return card
}

export function exchange(hand: Hand, seat: Seat, choices: number[]) {
  const piles = hand.discards
  check(hand.phase === "draw" && piles, "Not a draw turn.")
  const size = seat.cards.length
  check(
    Array.isArray(choices) &&
      choices.length <= size &&
      choices.every((index) => Number.isInteger(index) && index >= 0 && index < size) &&
      new Set(choices).size === choices.length,
    "Choose up to " + size + " different cards.",
  )
  const lowball = hand.options.game === tripleDraw
  const removed = choices.map((index) => seat.cards[index])
  if (lowball) (seat.discarded ??= []).push(...removed)
  for (const index of choices) {
    // With six five-card hands only 22 undealt cards remain. Use earlier
    // rounds first, then earlier players' discards if a full redraw needs them.
    const excluded = seat.discarded ?? []
    const replacement =
      hand.deck.pop() ??
      takeDiscard(piles.previous, excluded) ??
      (lowball ? takeDiscard(piles.current, excluded) : undefined)
    check(replacement !== undefined, "No replacement cards available.")
    seat.cards[index] = replacement
    seat.shown[index] = false
  }
  piles.current.push(...removed)
  seat.label = choices.length ? "Drew " + choices.length : "Stand pat"
  hand.sound = choices.length ? "deal" : "check"
}
