import { test } from "node:test"
import assert from "node:assert/strict"
import { deuceToSeven, score, unit } from "../lib/cards.ts"
import { change, legal, view, watch } from "../lib/engine.ts"
import { tripleDraw as game } from "../lib/shared.ts"
import { cards, table, turn, bet, draw, checkRound } from "./draw-helpers.mjs"

test("2–7 compares all five cards with high aces, penalizing pairs, straights and flushes", () => {
  const ranked = [
    "7s 5d 4s 3d 2h",
    "7c 6d 4d 3s 2c",
    "7h 6c 5h 3s 2d",
    "7h 6c 5h 4s 2d",
    "8s 5c 4s 3h 2s",
    "Ks Qc Jd 4c 2s",
    "As 5c 4s 3d 2h",
    "As Kd 5c 3s 2h",
    "2s 2c 5h 4s 3c",
    "2s 2c 6h 4s 3c",
    "3s 3c 5h 4s 2c",
    "3s 3h 2c 2d 4h",
    "2s 2h 2d 4c 3c",
    "6s 5h 4h 3d 2c",
    "7s 6h 5h 4d 3c",
    "7s 5s 4s 3s 2s",
    "As 5s 4s 3s 2s",
    "2s 2h 2d 3s 3d",
    "2s 2h 2d 2c 3d",
    "6s 5s 4s 3s 2s",
    "As Ks Qs Js Ts",
  ]
  const results = ranked.map((text) => deuceToSeven(cards(text)))
  for (let i = 1; i < ranked.length; i++)
    assert.ok(results[i - 1].score > results[i].score, ranked[i])
  assert.equal(results[0].score, deuceToSeven(cards("5s 4h 2c 3s 7d")).score)
  assert.equal(results[6].description, "Low · A-5-4-3-2")
  assert.match(results[16].description, /Flush/)
  assert.equal(Math.floor(score(cards(ranked[6])) / unit), 4)
})
test("2–7 pot limits, draw priority, four betting rounds and the low hand winning", () => {
  const room = table(2, { game })
  const hand = room.hand
  assert.equal(legal(room).max, 300)
  assert.throws(() => bet(room, "raise", 301))
  bet(room, "raise", 300)
  bet(room, "call")
  hand.seats[0].cards = cards("7s 5h 4c 3d 2s")
  hand.seats[1].cards = cards("6h 5c 4s 3h 2c")
  for (let round = 1; round <= 3; round++) {
    assert.equal(hand.phase, "draw")
    assert.equal(hand.street, round)
    assert.equal(hand.actor, 1)
    draw(room)
    assert.equal(hand.actor, 0)
    draw(room)
    assert.equal(legal(room).max, 600)
    checkRound(room)
  }
  assert.equal(hand.phase, "done")
  assert.deepEqual(hand.boards, [])
  assert.deepEqual(
    hand.seats.map((seat) => seat.prize),
    [600, 0],
  )
  assert.match(room.history[0], /Low · 7-5-4-3-2/)
})
test("all-in six-handed redraws keep 52 cards distinct, private and never return a seat’s discards", () => {
  let room = table(6, { game }, 100)
  checkRound(room)
  const seen = room.hand.seats.map((seat) => new Set(seat.cards))
  for (let step = 0; step < 18; step++) {
    room = JSON.parse(JSON.stringify(room))
    const hand = room.hand
    const actor = hand.actor
    assert.equal(actor, (step + 1) % 6)
    assert.equal(hand.phase, "draw")
    const acting = turn(room)
    const own = hand.seats[actor]
    assert.equal(own.cards.length, 5)
    assert.throws(() => draw(room, [5]))
    assert.throws(() => draw(room, [4, 4]))
    draw(room, [0, 1, 2, 3, 4])
    assert.throws(() => change(room, { ...acting, type: "draw", choices: [] }))
    for (const card of own.cards) {
      assert.ok(!seen[actor].has(card))
      seen[actor].add(card)
    }
    const all = [
      ...hand.deck,
      ...hand.discards.current,
      ...hand.discards.previous,
      ...hand.seats.flatMap((seat) => seat.cards),
    ]
    assert.deepEqual(
      all.sort((a, b) => a - b),
      Array.from({ length: 52 }, (_, i) => i),
    )
    for (const state of [view(room, acting.key, step), watch(room, step)]) {
      assert.ok(!("discards" in state.hand) && !("deck" in state.hand))
      for (const seat of state.hand.seats) {
        assert.ok(!("discarded" in seat))
        if (step < 17 && seat.id !== state.me) assert.deepEqual(seat.cards, [-1, -1, -1, -1, -1])
      }
    }
  }
  assert.equal(room.hand.phase, "done")
  assert.equal(
    room.players.reduce((sum, player) => sum + player.stack, 0),
    600,
  )
})
test("a 2–7 rotation slot skips board rules and supports a deliberate PLO bomb override", () => {
  const room = table(2, { game, mix: [game, "Hold’em"], bombEvery: 1, rabbit: true })
  assert.equal(room.hand.bomb, true)
  assert.equal(room.hand.options.double, false)
  assert.deepEqual(room.hand.boards, [])
  assert.equal(room.hand.phase, "draw")
  draw(room)
  draw(room)
  bet(room, "fold")
  assert.ok(!room.hand.rabbit)
  assert.equal(room.next.game, "Hold’em")
  const fixed = table(2, { game, bombEvery: 1, bombGame: "PLO5", double: true })
  assert.equal(fixed.hand.options.game, "PLO5")
  assert.equal(fixed.hand.boards.length, 2)
})
