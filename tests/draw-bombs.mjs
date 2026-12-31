import { test } from "node:test"
import assert from "node:assert/strict"
import { change, legal, view } from "../lib/engine.ts"
import { tripleDraw } from "../lib/shared.ts"
import { table, turn, bet, draw, checkRound } from "./draw-helpers.mjs"

for (const game of ["Badugi", tripleDraw]) {
  test(game + " bombs skip all opening bets and allow a pot-sized bet after draw one", () => {
    const room = table(3, { game, bomb: true, ante: 275, straddle: true, forced: 20, timer: 10 })
    const hand = room.hand
    assert.equal(hand.phase, "draw")
    assert.equal(hand.street, 1)
    assert.equal(hand.actor, 1)
    assert.ok(hand.until > 0)
    assert.equal(view(room, turn(room).key, 1).hand.legal, null)
    assert.ok(hand.seats.every((seat) => seat.paid === 275 && seat.bet === 0))
    assert.throws(() => bet(room, "check"), /turn has changed/)
    draw(room, [0])
    draw(room)
    draw(room)
    assert.equal(legal(room).max, 825)
    assert.equal(legal(room).call, 0)
    assert.throws(() => bet(room, "raise", 826))
    bet(room, "raise", 825)
    checkRound(room)
    assert.equal(hand.street, 2)
    change(room, { type: "void", key: "host", num: 1 })
    assert.ok(room.players.every((player) => player.stack === 10000))
  })

  test(game + " bomb all-ins still get every draw even with a short stack", () => {
    const room = table(6, { game, bombEvery: 1, double: true, ante: 250 }, 125)
    const hand = room.hand
    assert.ok(hand.seats.every((seat) => seat.paid === 125))
    for (let round = 1; round <= 3; round++) {
      for (let seat = 0; seat < 6; seat++) {
        assert.equal(hand.phase, "draw")
        assert.equal(hand.street, round)
        draw(room, [0, 1, 2, 3])
      }
    }
    assert.equal(hand.phase, "done")
    assert.equal(
      hand.seats.reduce((sum, seat) => sum + seat.prize, 0),
      750,
    )
    assert.equal(
      room.players.reduce((sum, player) => sum + player.stack, 0),
      750,
    )
  })

  test(game + " can replace a single board game without changing the rotation", () => {
    const room = table(2, {
      game: "Hold’em",
      mix: ["Hold’em", "PLO4"],
      bomb: true,
      bombGame: game,
      double: true,
    })
    assert.equal(room.hand.options.game, game)
    assert.equal(room.hand.phase, "draw")
    assert.equal(room.hand.options.double, false)
    draw(room)
    draw(room)
    bet(room, "fold")
    change(room, { type: "deal", key: "host", num: 1 })
    assert.equal(room.hand.options.game, "PLO4")
    assert.equal(room.hand.bomb, false)
    assert.equal(room.hand.street, 0)
    assert.deepEqual(room.hand.boards, [[]])
  })
}
