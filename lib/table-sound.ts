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

export function rabbitDelay(street: number, cardIndex: number) {
  return (
    610 +
    (street === 0 ? [0, 60, 120, 370, 650][cardIndex] : street === 1 ? (cardIndex - 3) * 280 : 0)
  )
}

// Compare actual transitions. Polls, re-seating and UI changes are silent.
export function tableSounds(before: Hand, hand: Hand): Hit[] {
  if (!hand) return []
  const hits: Hit[] = []
  const fresh = before?.num !== hand.num
  const done = hand.phase === "done"
  if (fresh) {
    hits.push(["deal", 0, 0.74], ["deal", 98, 0.65], ["deal", 202, 0.76])
  } else if (
    before &&
    before.seq !== hand.seq &&
    hand.sound &&
    Object.hasOwn(variants, hand.sound)
  ) {
    hits.push([hand.sound as Effect, 0, 1])
  }
  if (hand.rabbit && !before?.rabbit) {
    const cards = hand.street === 0 ? [0, 1, 2, 3, 4] : hand.street === 1 ? [3, 4] : [4]
    for (const card of cards) hits.push(["board", rabbitDelay(hand.street, card) + 20, 0.57])
  } else if (!hand.rabbit) {
    const prev = fresh ? 0 : (before?.boards[0]?.length ?? 0)
    const shown = hand.boards[0]?.length ?? 0
    const count = Math.min(3, shown - prev)
    const start = fresh ? 325 : hand.sound === "allin" ? 315 : 185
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
function samples(audioContext: AudioContext) {
  if (!pending) {
    pending = fetch("/table-foley-v1.wav", { cache: "force-cache" })
      .then((res) => {
        if (!res.ok) throw Error("Audio unavailable")
        return res.arrayBuffer()
      })
      .then((bytes) => audioContext.decodeAudioData(bytes))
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
  const audioContext = context,
    master = output,
    token = generation,
    when = performance.now()
  try {
    const buffer = await samples(audioContext)
    if (
      token !== generation ||
      document.hidden ||
      audioContext.state !== "running" ||
      performance.now() - when > 400
    )
      return
    const start = audioContext.currentTime + 0.005
    for (const [kind, ms, volume] of hits) {
      const variantCount = variants[kind],
        prev = last.get(kind)
      const variant =
        prev === undefined
          ? Math.floor(Math.random() * variantCount)
          : (prev + 1 + Math.floor(Math.random() * (variantCount - 1))) % variantCount
      last.set(kind, variant)
      const [offset, duration] = cues[kind + variant]
      const src = audioContext.createBufferSource(),
        gain = audioContext.createGain()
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
