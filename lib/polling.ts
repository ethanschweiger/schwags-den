// Each sync reaches the Worker. Keep background heartbeats only for seats
// that have a server-side disconnect timer (16 s for hosts, 35 s for blackjack).
export type PollMode = "lobby" | "spectator" | "poker" | "host" | "blackjack"

export function pollDelay(mode: PollMode, hidden: boolean, failures = 0): number | null {
  const visibleDelay = mode === "lobby" ? 10000 : mode === "spectator" ? 2500 : 1800
  const hiddenDelay = mode === "host" ? 5000 : mode === "blackjack" ? 12000 : null
  const base = hidden ? hiddenDelay : visibleDelay
  const cap = mode === "host" ? 6500 : mode === "blackjack" ? 16000 : 30000
  return base === null ? null : Math.min(base * 2 ** Math.min(failures, 5), cap)
}

type PollOptions = {
  immediate?: boolean
  wakeIn?: () => number | undefined
}

// A failed poll returns false. Schedule from completion so slow connections
// never stack requests. A foreground event during a request queues one refresh.
export function startPolling(
  mode: PollMode,
  poll: (signal: AbortSignal) => Promise<void | boolean>,
  { immediate = true, wakeIn }: PollOptions = {},
) {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let failures = 0
  let running = false
  let refresh = false

  function schedule(now: boolean) {
    clearTimeout(timer)
    if (controller.signal.aborted) return
    let delay = now ? 0 : pollDelay(mode, document.hidden, failures)
    if (delay === null) return
    if (!now && !failures && !document.hidden) {
      const remaining = wakeIn?.()
      if (remaining !== undefined && remaining > 0) delay = Math.min(delay, remaining + 50)
    }
    timer = setTimeout(run, delay)
  }

  async function run() {
    running = true
    try {
      failures = await poll(controller.signal) === false ? failures + 1 : 0
    } catch {
      failures++
    } finally {
      running = false
      schedule(refresh)
      refresh = false
    }
  }

  function visibilityChanged() {
    refresh = !document.hidden
    if (!running) {
      schedule(refresh)
      refresh = false
    }
  }

  document.addEventListener("visibilitychange", visibilityChanged)
  schedule(immediate)
  return () => {
    document.removeEventListener("visibilitychange", visibilityChanged)
    controller.abort()
    clearTimeout(timer)
  }
}
