import { cues } from "./foley-cues.ts"
import type { State } from "./engine"

const variants = {
  deal: 4,
  board: 3,
  check: 3,
  fold: 3,
  call: 3,
  bet: 3,
  raise: 3,
  allin: 2,
  win: 2,
}
export type Effect = keyof typeof variants
type Hit = [effect: Effect, delayMs: number, volume: number]
type Hand = State["hand"]

export function rabbitDelay(street: number, k: number) {
  return 610 + (street === 0 ? [0, 60, 120, 370, 650][k] : street === 1 ? (k - 3) * 280 : 0)
}

// Compare actual transitions. Polls, re-seating and UI changes are silent.
export function tableSounds(before: Hand, h: Hand): Hit[] {
  if (!h) return []
  const hits: Hit[] = []
  const fresh = before?.num !== h.num
  const done = h.phase === "done"
  if (fresh) {
    hits.push(["deal", 0, 0.74], ["deal", 98, 0.65], ["deal", 202, 0.76])
  } else if (before && before.seq !== h.seq && h.sound && Object.hasOwn(variants, h.sound)) {
    hits.push([h.sound as Effect, 0, 1])
  }
  if (h.rabbit && !before?.rabbit) {
    const cards = h.street === 0 ? [0, 1, 2, 3, 4] : h.street === 1 ? [3, 4] : [4]
    for (const card of cards) hits.push(["board", rabbitDelay(h.street, card) + 20, 0.57])
  } else if (!h.rabbit) {
    const prev = fresh ? 0 : (before?.boards[0]?.length ?? 0)
    const shown = h.boards[0]?.length ?? 0
    const count = Math.min(3, shown - prev)
    const start = fresh ? 325 : h.sound === "allin" ? 315 : 185
    for (let i = 0; i < count; i++) hits.push(["board", start + i * 82, 0.68])
  }
  if (done && (fresh || before?.phase !== "done")) {
    const tail = hits.at(-1)
    hits.push(["win", tail ? tail[1] + (tail[0] === "allin" ? 415 : 239) : 85, 0.87])
  }
  return hits
}

let context: AudioContext | undefined, output: GainNode | undefined
let pending: Promise<AudioBuffer> | undefined
let generation = 0
const last = new Map<Effect, number>()
const playing = new Set<AudioBufferSourceNode>()
export const soundVolume = () =>
  Math.max(0, Math.min(100, Number(localStorage.getItem("sd-volume") ?? "70")))
export function setVolume(value: number) {
  localStorage.setItem("sd-volume", String(value))
  if (context && output) output.gain.setTargetAtTime(value / 100, context.currentTime, 0.015)
}
function samples(ac: AudioContext) {
  if (!pending) {
    pending = fetch("/table-foley-v1.wav", { cache: "force-cache" })
      .then((res) => {
        if (!res.ok) throw Error("Audio unavailable")
        return res.arrayBuffer()
      })
      .then((bytes) => ac.decodeAudioData(bytes))
      .catch((error) => {
        pending = undefined
        throw error
      })
  }
  return pending
}
export function unlock() {
  try {
    if (!context) {
      context = new AudioContext({ latencyHint: "interactive" })
      output = context.createGain()
      output.gain.value = soundVolume() / 100
      output.connect(context.destination)
    }
    if (context.state !== "running") void context.resume().catch(() => {})
    void samples(context).catch(() => {})
  } catch {}
}
export function silence() {
  generation++
  for (const source of playing) {
    try {
      source.stop()
    } catch {}
  }
  playing.clear()
}
export async function playHits(hits: Hit[]) {
  if (
    !hits.length ||
    !context ||
    !output ||
    document.hidden ||
    localStorage.getItem("rc-quiet") === "yes"
  )
    return
  const ac = context,
    master = output,
    token = generation,
    when = performance.now()
  try {
    const buffer = await samples(ac)
    if (
      token !== generation ||
      document.hidden ||
      ac.state !== "running" ||
      performance.now() - when > 400
    )
      return
    const start = ac.currentTime + 0.005
    for (const [kind, ms, volume] of hits) {
      const n = variants[kind],
        prev = last.get(kind)
      const i =
        prev === undefined
          ? Math.floor(Math.random() * n)
          : (prev + 1 + Math.floor(Math.random() * (n - 1))) % n
      last.set(kind, i)
      const [offset, duration] = cues[kind + i]
      const src = ac.createBufferSource(),
        gain = ac.createGain()
      src.buffer = buffer
      src.playbackRate.value = 0.985 + Math.random() * 0.03
      gain.gain.value = volume
      src.connect(gain)
      gain.connect(master)
      playing.add(src)
      src.onended = () => {
        playing.delete(src)
        src.disconnect()
        gain.disconnect()
      }
      src.start(start + ms / 1000, offset, duration)
    }
  } catch {}
}
