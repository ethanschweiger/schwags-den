import type { State } from "../../lib/engine.ts"
import { money } from "../../lib/shared.ts"

export type Choice =
  | { kind: "check" | "checkFold" | "fold" }
  | { kind: "call"; call: number; high: number }
  | { kind: "draw"; choices: number[] }

export function actionLabel(choice: Choice) {
  switch (choice.kind) {
    case "check":
      return "Check"
    case "checkFold":
      return "Check/Fold"
    case "fold":
      return "Fold"
    case "call":
      return "Call " + money(choice.call)
    case "draw":
      return choice.choices.length
        ? "Draw " + choice.choices.length + (choice.choices.length === 1 ? " card" : " cards")
        : "Stand pat"
  }
}

export function queueAction(table: State, choice: Choice) {
  const hand = table.hand!
  return { code: table.code, me: table.me, num: hand.num, street: hand.street, choice }
}

export type Queued = ReturnType<typeof queueAction>

// An intention only becomes a command once the dealer gives this seat
// the turn. A raise can change the price even when a short stack caps the call.
export function resolveQueue(table: State, queued: Queued) {
  const { hand, me } = table
  if (
    !hand ||
    table.pause ||
    table.spectator ||
    table.code !== queued.code ||
    me !== queued.me ||
    hand.num !== queued.num ||
    hand.street !== queued.street
  )
    return null
  const { choice } = queued
  const turn = hand.actor === me
  const { num, seq } = hand
  if (choice.kind === "draw") {
    if (hand.phase !== "draw") return null
    if (!turn) return hand.waiting?.type === "draw" ? "waiting" : null
    return { type: "draw", choices: choice.choices, num, seq }
  }
  if (hand.phase !== "play") return null
  const price = turn ? hand.legal : hand.waiting?.type === "play" ? hand.waiting : null
  if (!price) return null
  if (
    choice.kind === "call" &&
    (!price.call || choice.call !== price.call || choice.high !== price.high)
  )
    return null
  if (choice.kind === "fold" && !price.call) return null
  if (choice.kind === "check" && price.call) return null
  if (!turn) return "waiting"
  const kind = choice.kind === "checkFold" ? (price.call ? "fold" : "check") : choice.kind
  return { type: "act", kind, num, seq }
}
