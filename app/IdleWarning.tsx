"use client"
import { useEffect, useState } from "react"
import { Timer } from "lucide-react"
import { WARNING_MS } from "../lib/idle"

type Props = { deadline?: number; now?: number; keep?: () => void; busy: boolean }
export function IdleWarning({ deadline, now, keep, busy }: Props) {
  const [remaining, setRemaining] = useState<number | null>(null)
  useEffect(() => {
    if (!deadline || !now) {
      setRemaining(null)
      return
    }
    // Count against the server's clock even if the player's clock is wrong.
    const end = Date.now() + (deadline - now)
    let timer = 0
    const update = () => {
      const ms = end - Date.now()
      if (ms > WARNING_MS) {
        setRemaining(null)
        timer = window.setTimeout(update, ms - WARNING_MS)
        return
      }
      setRemaining(Math.max(0, Math.ceil(ms / 1000)))
      if (ms > 0) timer = window.setTimeout(update, 1000)
    }
    update()
    return () => clearTimeout(timer)
  }, [deadline, now])
  if (remaining === null || !deadline) return null
  return (
    <div className="idleWarning">
      <span>
        <Timer aria-hidden="true" />
        {remaining > 0 ? (
          <>
            Idle table resets in{" "}
            <b role="timer">
              {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
            </b>
          </>
        ) : (
          "Resetting idle table…"
        )}
      </span>
      {keep && remaining > 0 && (
        <button type="button" onClick={keep} disabled={busy}>
          Keep table open
        </button>
      )}
    </div>
  )
}
