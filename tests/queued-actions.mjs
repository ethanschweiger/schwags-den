import { test } from "node:test"
import assert from "node:assert/strict"
import { change, view, watch } from "../lib/engine.ts"
import { queueAction, resolveQueue } from "../app/poker/queuedMoves.ts"
import { tripleDraw } from "../lib/shared.ts"
import { table, bet, draw, checkRound } from "./draw-helpers.mjs"

function player(room, index) {
  return room.players.find((player) => player.id === room.hand.seats[index].id)
}
const at = (room, index) => view(room, player(room, index).key, 1)
const queue = (state, kind) => queueAction(state, { kind })
function call(state) {
  const { call, high } = state.hand.waiting
  return queueAction(state, { kind: "call", call, high })
}
const holdem = (count = 3, options = {}) => table(count, { game: "Hold’em", ...options })

test("waiting players get private prices, never a live action or a spectator offer", () => {
  const room = holdem()
  assert.equal(at(room, 0).hand.waiting, null)
  assert.equal(at(room, 1).hand.legal, null)
  assert.deepEqual(at(room, 1).hand.waiting, { type: "play", high: 100, call: 50 })
  assert.deepEqual(at(room, 2).hand.waiting, { type: "play", high: 100, call: 0 })
  assert.equal(watch(room, 1).hand.waiting, null)
  change(room, { type: "join", key: "late", name: "Late" })
  assert.equal(view(room, "late", 1).hand.waiting, null)
  bet(room, "fold")
  assert.equal(at(room, 0).hand.waiting, null)
})

test("queued checks execute once for free, including a big blind option", () => {
  const room = holdem()
  const queued = queue(at(room, 2), "check")
  assert.equal(resolveQueue(at(room, 2), queued), "waiting")
  assert.equal(resolveQueue(at(room, 2), queue(at(room, 2), "fold")), null)
  bet(room)
  assert.equal(resolveQueue(at(room, 2), queued), "waiting")
  bet(room)
  const command = resolveQueue(at(room, 2), queued)
  assert.deepEqual(command, { type: "act", kind: "check", num: 1, seq: room.hand.seq })
  const request = { ...command, key: player(room, 2).key }
  change(room, request)
  assert.equal(room.hand.street, 1)
  assert.equal(resolveQueue(at(room, 2), queued), null)
  assert.throws(() => change(room, request), /turn has changed/)
})

test("a bet cancels check, converts check/fold to fold and leaves fold valid through a raise", () => {
  const room = holdem(3, { bomb: true })
  const state = at(room, 0)
  const check = queue(state, "check")
  const either = queue(state, "checkFold")
  bet(room, "raise", 100)
  const facing = at(room, 0)
  assert.equal(resolveQueue(facing, check), null)
  assert.equal(resolveQueue(facing, either), "waiting")
  const fold = queue(facing, "fold")
  const exact = call(facing)
  bet(room, "raise", 300)
  const turn = at(room, 0)
  assert.equal(resolveQueue(turn, exact), null)
  assert.equal(resolveQueue(turn, check), null)
  assert.equal(resolveQueue(turn, either).kind, "fold")
  assert.equal(resolveQueue(turn, fold).kind, "fold")
})

test("check/fold checks when free and a checked seat waits for a new bet", () => {
  const room = holdem(3, { bomb: true })
  const either = queue(at(room, 2), "checkFold")
  bet(room)
  assert.equal(at(room, 1).hand.waiting, null)
  assert.equal(resolveQueue(at(room, 2), either).kind, "check")
  bet(room, "raise", 100)
  assert.equal(at(room, 1).hand.waiting.call, 100)
})

test("exact call survives unrelated updates and uses the latest turn sequence", () => {
  const room = holdem(4)
  const queued = call(at(room, 1))
  change(room, { type: "chat", key: "host", text: "Hello" })
  assert.equal(resolveQueue(at(room, 1), queued), "waiting")
  bet(room)
  bet(room)
  const command = resolveQueue(at(room, 1), queued)
  assert.deepEqual(command, { type: "act", kind: "call", num: 1, seq: room.hand.seq })
  change(room, { ...command, key: player(room, 1).key })
  assert.equal(room.hand.seats[1].bet, 100)
  assert.equal(at(room, 1).hand.waiting, null)
})

test("a raise cancels even an unchanged all-in price, and short blinds use the real price", () => {
  const room = holdem(4)
  player(room, 1).stack = 25
  player(room, 2).stack = 0
  room.hand.seats[2].bet = 30
  assert.deepEqual(at(room, 0).hand.waiting, { type: "play", call: 100, high: 100 })
  assert.equal(at(room, 2).hand.waiting, null)
  const queued = call(at(room, 1))
  assert.equal(queued.choice.call, 25)
  bet(room, "raise", 200)
  assert.equal(at(room, 1).hand.waiting.call, 25)
  assert.equal(resolveQueue(at(room, 1), queued), null)
  bet(room)
  assert.equal(resolveQueue(at(room, 1), queued), null)
})

test("pauses, changes of seat or room, runouts and new hands invalidate choices", () => {
  const room = holdem()
  const state = at(room, 1)
  const queued = call(state)
  assert.equal(resolveQueue({ ...state, code: "ROOM22" }, queued), null)
  assert.equal(resolveQueue(at(room, 2), queued), null)
  assert.equal(resolveQueue(watch(room, 1), queued), null)
  change(room, { type: "pause", key: "host" })
  assert.equal(at(room, 1).hand.waiting, null)
  assert.equal(resolveQueue(at(room, 1), queued), null)
  change(room, { type: "void", num: 1, key: "host" })
  assert.equal(resolveQueue(view(room, "host", 1), queued), null)
  change(room, { type: "deal", num: 1, key: "host" })
  assert.equal(resolveQueue(view(room, player(room, 0).key, 1), queued), null)
  const headsUp = holdem(2)
  const either = queue(at(headsUp, 1), "checkFold")
  bet(headsUp, "raise", 10000)
  bet(headsUp)
  assert.equal(headsUp.hand.phase, "run")
  assert.equal(resolveQueue(at(headsUp, 1), either), null)
})

for (const game of ["Badugi", tripleDraw]) {
  test(game + " queues exact discard positions until this draw only", () => {
    const room = table(3, { game, bomb: true })
    const state = at(room, 0)
    const original = room.hand.seats[0].cards.slice()
    const queued = queueAction(state, { kind: "draw", choices: [0, 2] })
    assert.deepEqual(state.hand.waiting, { type: "draw" })
    assert.equal(resolveQueue(state, queued), "waiting")
    assert.equal(watch(room, 1).hand.waiting, null)
    draw(room)
    assert.equal(at(room, 1).hand.waiting, null)
    assert.equal(resolveQueue(at(room, 0), queued), "waiting")
    draw(room, [1])
    const command = resolveQueue(at(room, 0), queued)
    assert.deepEqual(command, { type: "draw", choices: [0, 2], num: 1, seq: room.hand.seq })
    change(room, { ...command, key: player(room, 0).key })
    const now = room.hand.seats[0].cards
    assert.deepEqual(
      now.map((card, index) => card !== original[index]),
      original.map((_, index) => index === 0 || index === 2),
    )
    assert.equal(resolveQueue(at(room, 0), queued), null)
    checkRound(room)
    assert.equal(resolveQueue(at(room, 0), queued), null)
  })
  test(game + " all-in seats can queue stand pat", () => {
    const room = table(2, { game, bomb: true }, 100)
    const queued = queueAction(at(room, 0), { kind: "draw", choices: [] })
    assert.equal(resolveQueue(at(room, 0), queued), "waiting")
    draw(room)
    assert.deepEqual(resolveQueue(at(room, 0), queued), {
      type: "draw",
      choices: [],
      seq: room.hand.seq,
      num: 1,
    })
  })
}
