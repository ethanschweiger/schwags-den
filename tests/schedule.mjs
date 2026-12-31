import { test } from "node:test"
import assert from "node:assert/strict"
import { create, change, view } from "../lib/engine.ts"
import { draw, checkRound } from "./draw-helpers.mjs"
import { defaultConfig, tripleDraw } from "../lib/shared.ts"
import { preview, rotationOrder, upcoming, setRotation, rotationChanged } from "../lib/schedule.ts"

function setup(config) {
  const room = create("SCHED2", "host", "Host", { ...defaultConfig, ...config })
  for (const name of ["Two", "Three"]) change(room, { key: name, name, type: "join" })
  change(room, {
    key: "host",
    type: "stacks",
    stacks: Object.fromEntries(room.players.map((player) => [player.id, 100000])),
  })
  return room
}
const deal = (room) => change(room, { type: "deal", key: "host", num: room.num })
function finish(room) {
  const hand = room.hand
  while (hand.phase === "play") {
    const actor = hand.seats[hand.actor]
    const player = room.players.find((player) => player.id === actor.id)
    change(room, { key: player.key, type: "act", num: room.num, seq: hand.seq, kind: "fold" })
  }
  assert.equal(hand.phase, "done")
}
const list = (room, count = 5) => preview(room.next, upcoming(view(room, "host", 1)), count)
const labels = (hands) =>
  hands.map((hand) => hand.game + (hand.double ? " double" : hand.bomb ? " bomb" : ""))

test("a numbered rotation can be reordered and reduced to one game", () => {
  const sequence = setRotation(defaultConfig, ["PLO4", "Badugi", "Hold’em"])
  assert.deepEqual(rotationOrder({ ...sequence, game: "Badugi" }), ["Badugi", "Hold’em", "PLO4"])
  assert.ok(rotationChanged(sequence, setRotation(sequence, ["PLO4", "Hold’em", "Badugi"])))
  assert.equal(
    rotationChanged(sequence, { ...sequence, stand: 100, seven: 100, bombEvery: 3 }),
    false,
  )
  const single = setRotation(sequence, ["PLO6"])
  assert.equal(single.game, "PLO6")
  assert.deepEqual(single.mix, [])
})
test("rotation, extra next bomb and a recurring override agree with the next real deals", () => {
  const room = setup({
    mix: ["Hold’em", "Badugi", "PLO4"],
    every: 2,
    bomb: true,
    bombEvery: 3,
    bombGame: "PLO5",
    double: true,
    stand: 10,
    seven: 25,
  })
  const before = structuredClone(room)
  const expected = list(room, 12)
  assert.deepEqual(room, before)
  assert.deepEqual(labels(expected.slice(0, 6)), [
    "PLO5 double",
    "Hold’em",
    "PLO5 double",
    "Badugi",
    "PLO4",
    "PLO5 double",
  ])
  for (const [index, plan] of expected.entries()) {
    deal(room)
    assert.equal(room.hand.options.game, plan.game)
    assert.equal(room.hand.bomb, plan.bomb)
    assert.equal(room.hand.boards.length, plan.double ? 2 : plan.game === "Badugi" ? 0 : 1)
    assert.equal(room.hand.options.stand, 10)
    assert.equal(room.hand.options.seven, 25)
    const live = list(room, 1)
    if (index < expected.length - 1) assert.deepEqual(live[0], expected[index + 1])
    finish(room)
    assert.deepEqual(list(room, 1), live)
  }
})
test("every-hand mode includes draw games and still allows a fixed board game", () => {
  const room = setup({ mix: ["Hold’em", "Badugi", "PLO6"], bombEvery: 1 })
  assert.deepEqual(labels(list(room, 4)), [
    "Hold’em bomb",
    "Badugi bomb",
    "PLO6 bomb",
    "Hold’em bomb",
  ])
  change(room, { type: "config", key: "host", config: { ...room.next, bombGame: "PLO4" } })
  assert.deepEqual(labels(list(room)), Array(5).fill("PLO4 bomb"))
})
test("skipping just the next scheduled bomb preserves future cadence", () => {
  const room = setup({ bombEvery: 2 })
  deal(room)
  assert.equal(list(room)[0].bomb, true)
  change(room, { type: "config", key: "host", config: { ...room.next, skipBomb: true } })
  assert.deepEqual(
    list(room).map((hand) => hand.bomb),
    [false, false, true, false, true],
  )
  finish(room)
  deal(room)
  assert.equal(room.hand.bomb, false)
  assert.equal(room.next.skipBomb, undefined)
  assert.equal(room.next.bombEvery, 2)
  finish(room)
  deal(room)
  finish(room)
  deal(room)
  assert.equal(room.hand.bomb, true)
})
test("partially completed dealer orbits keep their place after side game changes", () => {
  const room = setup({ mix: ["Hold’em", "PLO5"], orbit: true })
  deal(room)
  change(room, { type: "config", key: "host", config: { ...room.next, stand: 10 } })
  assert.deepEqual(labels(list(room)), ["Hold’em", "Hold’em", "PLO5", "PLO5", "PLO5"])
  change(room, { type: "config", key: "host", config: { ...room.next, every: 2, orbit: false } })
  assert.equal(room.progress, 0)
  assert.deepEqual(labels(list(room)), ["Hold’em", "Hold’em", "PLO5", "PLO5", "Hold’em"])
})

test("every-hand PLO4 → 2–7 → Badugi matches the preview and only doubles PLO4", () => {
  const room = setup({
    game: "PLO4",
    mix: ["PLO4", tripleDraw, "Badugi"],
    bombEvery: 1,
    double: true,
    ante: 375,
  })
  const cycle = ["PLO4 double", "2–7 Triple Draw bomb", "Badugi bomb"]
  const planned = list(room, 6)
  assert.deepEqual(labels(planned), [...cycle, ...cycle])
  for (const plan of planned) {
    deal(room)
    const hand = room.hand
    assert.equal(hand.bomb, true)
    assert.equal(hand.options.game, plan.game)
    assert.equal(hand.options.double, plan.double)
    assert.equal(room.next.double, true)
    assert.ok(hand.seats.every((seat) => seat.paid === 375 && seat.bet === 0))
    if (plan.game === "PLO4") {
      assert.deepEqual(
        hand.boards.map((board) => board.length),
        [3, 3],
      )
      finish(room)
    } else {
      assert.deepEqual(hand.boards, [])
      for (let round = 1; round <= 3; round++) {
        assert.equal(hand.street, round)
        for (const actor of [1, 2, 0]) {
          assert.equal(hand.actor, actor)
          draw(room)
        }
        assert.equal(hand.phase, "play")
        checkRound(room)
      }
      assert.equal(hand.phase, "done")
      assert.equal(
        hand.seats.reduce((sum, seat) => sum + seat.prize, 0),
        1125,
      )
    }
  }
})
