// Only run against a disposable local database. Do not log commands or frames.
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { once } from "node:events"
import { defaultConfig } from "../lib/shared.ts"
const [url, countText = "1", mode] = process.argv.slice(2)
const count = Number(countText)
const owner = process.env.TEST_OWNER
assert.match(url ?? "", /^http:\/\/(127\.0\.0\.1|localhost):\d+$/)
assert.ok(/^[a-f0-9]{64}$/.test(owner ?? ""), "Use a disposable TEST_OWNER")
assert.ok([1, 10, 50].includes(count) && (!mode || (mode === "legacy" && count === 1)))
const latencies = []
const errors = []
const sockets = new Set()
async function post(body) {
  const res = await fetch(url + "/api/table", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw Error(body.type + " HTTP " + res.status)
  return res.json()
}
async function connect(code, key) {
  const ws = new WebSocket(
    url.replace("http:", "ws:") + "/api/table" + (mode ? "" : "?room=" + code),
  )
  sockets.add(ws)
  await once(ws, "open", { signal: AbortSignal.timeout(15000) })
  let id = 0
  return (type, fields = {}) =>
    new Promise((resolve, reject) => {
      const current = ++id
      const timer = setTimeout(() => finish(null), 15000)
      function finish(reply) {
        clearTimeout(timer)
        ws.removeEventListener("message", receive)
        if (reply?.status === 200) resolve(reply.body)
        else reject(Error(type + " " + (reply?.status ?? "timeout")))
      }
      function receive(event) {
        const frame = JSON.parse(event.data)
        if (frame.id === current) finish(frame)
      }
      ws.addEventListener("message", receive)
      ws.send(JSON.stringify({ id: current, body: { type, code, key, ...fields } }))
    })
}

const tables = []
async function prepare() {
  const key = randomBytes(32).toString("hex")
  const guestKey = randomBytes(32).toString("hex")
  const host = await post({ type: "create", name: "Host", key, config: defaultConfig, owner })
  const code = host.code
  tables.push({ key, code })
  const guest = await post({ type: "join", name: "Guest", code, key: guestKey, position: 1 })
  const [first, second] = await Promise.all([connect(code, key), connect(code, guestKey)])
  await Promise.all([first("sync"), second("sync")])
  let state = await first("stacks", {
    stacks: { [host.me]: 100000, [guest.me]: 100000 },
    rev: guest.rev,
  })
  async function hand(measure) {
    state = await first("deal", { num: state.num })
    // Heads up, the button calls and the big blind checks. Check down every street.
    for (let turn = 0; turn < 8; turn++) {
      const { actor, num, seq } = state.hand
      const send = actor === host.me ? first : second
      const start = performance.now()
      state = await send("act", { kind: turn === 0 ? "call" : "check", num, seq })
      if (measure) latencies.push(performance.now() - start)
    }
    assert.equal(state.hand.phase, "done")
  }
  return hand
}
function report(results) {
  for (const result of results)
    if (result.status === "rejected")
      errors.push(
        result.reason?.message?.match(
          /^(?:create|join|act|deal|close|sync|stacks) (?:HTTP )?(?:\d+|timeout)$/,
        )?.[0] ?? "unexpected failure",
      )
}
try {
  const setup = await Promise.allSettled(Array.from({ length: count }, prepare))
  report(setup)
  const hands = setup.filter((r) => r.status === "fulfilled").map((r) => r.value)
  report(await Promise.allSettled(hands.map((hand) => hand(false))))
  if (!errors.length)
    report(
      await Promise.allSettled(
        hands.map(async (hand) => {
          for (let i = 0; i < 10; i++) await hand(true)
        }),
      ),
    )
} finally {
  for (const socket of sockets) socket.close()
  report(
    await Promise.allSettled(tables.map(({ key, code }) => post({ type: "close", key, code }))),
  )
}
latencies.sort((a, b) => a - b)
const pct = (p) => latencies[Math.ceil(p * latencies.length) - 1]?.toFixed(2) ?? null
console.log(
  JSON.stringify({
    tables: count,
    moves: latencies.length,
    p50_ms: pct(0.5),
    p95_ms: pct(0.95),
    errors: errors.length,
    reasons: [...new Set(errors)],
  }),
)
if (errors.length || latencies.length !== count * 80) process.exitCode = 1
