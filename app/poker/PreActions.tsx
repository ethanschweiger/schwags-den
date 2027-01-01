import { Check, Square } from "lucide-react"
import type { State } from "../../lib/engine.ts"
import { actionLabel, type Choice } from "./queuedMoves.ts"
import type { ActionQueue } from "./useQueuedAction.ts"

export function PreActions({ table, queue }: { table: State; queue: ActionQueue }) {
  const hand = table.hand!
  const { choice, choose, ready } = queue
  const price = hand.waiting
  if (ready && choice)
    return (
      <div className="preActions">
        <small role="status">Your turn · Queued</small>
        <button className="queued" onClick={() => choose(null)}>
          {choice.kind === "checkFold"
            ? ready.kind === "fold"
              ? "Fold"
              : "Check"
            : actionLabel(choice)}{" "}
          · Cancel
        </button>
      </div>
    )
  if (price?.type !== "play") return null
  const { call, high } = price
  const player = table.players.find((player) => player.id === table.me)!
  const actor = table.players.find((player) => player.id === hand.actor)
  const options: Choice[] = call
    ? [{ kind: "fold" }, { kind: "call", call, high }]
    : [{ kind: "checkFold" }, { kind: "check" }]
  return (
    <div className="preActions" role="group" aria-label="Queue action">
      <small role="status">
        {actor?.name} to act · {choice ? "Queued · Tap to cancel" : "Queue action"}
      </small>
      <div className="row">
        {options.map((option) => {
          const active =
            option.kind === choice?.kind || (option.kind === "fold" && choice?.kind === "checkFold")
          return (
            <button
              type="button"
              key={option.kind === "call" ? "call-" + high : option.kind}
              aria-pressed={active}
              onClick={() => choose(active ? null : option)}
            >
              {active ? <Check /> : <Square />}
              {actionLabel(option)}
              {option.kind === "call" && call === player.stack && " (all-in)"}
            </button>
          )
        })}
      </div>
    </div>
  )
}
