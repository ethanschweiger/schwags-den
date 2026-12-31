import { useEffectEvent, useLayoutEffect, useState } from "react"
import type { State } from "../../lib/engine.ts"
import { actionLabel, queueAction, resolveQueue, type Choice, type Queued } from "./queuedMoves.ts"
import type { SendFn } from "./types.ts"

export function useQueuedAction(
  table: State,
  online: boolean,
  busy: boolean,
  send: SendFn,
  notify: (message: string) => void,
) {
  const [pending, setPending] = useState<Queued | null>(null)
  const result = pending && online ? resolveQueue(table, pending) : null
  const ready = result && result !== "waiting" ? result : null
  const choose = (choice: Choice | null) => setPending(choice ? queueAction(table, choice) : null)

  const clearInvalid = useEffectEvent(() => {
    if (!pending) return
    setPending(null)
    if (
      online &&
      table.hand?.num === pending.num &&
      table.hand.phase === "play" &&
      table.hand.street === pending.street &&
      !table.pause &&
      (pending.choice.kind === "call" || pending.choice.kind === "check")
    ) {
      notify("Bet changed · " + actionLabel(pending.choice) + " canceled")
    }
  })
  useLayoutEffect(() => {
    if (pending && !result) clearInvalid()
  }, [pending, result])

  // Chat and heartbeat updates must neither restart this delay nor cause
  // a second send. Consume the choice even if its reply is lost.
  const execute = useEffectEvent(() => {
    if (!ready || busy) return
    setPending(null)
    void send(ready)
  })
  const seq = ready?.seq
  useLayoutEffect(() => {
    if (seq === undefined || busy) return
    const timer = window.setTimeout(execute, 300)
    return () => window.clearTimeout(timer)
  }, [pending, seq, busy])

  return { choice: result ? pending!.choice : null, choose, ready }
}
export type ActionQueue = ReturnType<typeof useQueuedAction>
