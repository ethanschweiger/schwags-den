import assert from "node:assert/strict"
import { test } from "node:test"
import { readFileSync } from "node:fs"
import { tableSounds } from "../lib/table-sound.ts"
import { cues } from "../lib/foley-cues.ts"

const pre = { num: 1, phase: "play", seq: 1, boards: [[]], street: 0 }
const names = (a, b) => tableSounds(a, b).map((t) => t[0])
test("polls and restored seats are silent, each move has its own sound", () => {
  assert.deepEqual(names(null, pre), ["deal", "deal", "deal"])
  for (const sound of ["call", "bet", "allin", "raise", "check", "fold"]) {
    const hand = { ...pre, seq: 2, sound }
    assert.deepEqual(names(pre, hand), [sound])
    assert.deepEqual(names(hand, { ...hand }), [])
  }
})
test("flop, settlement and rabbit hunt follow the action without repeating it", () => {
  const flop = { ...pre, sound: "check", street: 1, seq: 3, boards: [[3, 4, 5]] }
  assert.deepEqual(names(pre, flop), ["check", "board", "board", "board"])
  const done = { ...flop, sound: "fold", seq: 4, phase: "done" }
  assert.deepEqual(names(flop, done), ["fold", "win"])
  assert.deepEqual(names(done, { ...done, rabbit: true, boards: [[3, 4, 5, 6, 7]] }), [
    "board",
    "board",
  ])
  assert.deepEqual(names(done, done), [])
})
test("audio sprite has isolated nonempty clips for all nine kinds of effect", () => {
  const wav = readFileSync(new URL("../public/table-foley-v1.wav", import.meta.url))
  const rate = wav.readUInt32LE(24)
  assert.equal(wav.readUInt16LE(22), 1)
  const seconds = (wav.length - 44) / (rate * 2)
  let end = 0
  for (const [offset, duration] of Object.values(cues)) {
    assert.ok(offset >= end && duration > 0.05 && offset + duration < seconds)
    end = offset + duration
  }
  for (const action of ["call", "bet", "raise", "allin", "check", "fold", "win", "deal", "board"]) {
    assert.ok(cues[action + 0] && cues[action + 1])
  }
})
