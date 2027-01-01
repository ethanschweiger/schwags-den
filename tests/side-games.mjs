import assert from "node:assert/strict"
import { test } from "node:test"
import { change, create, legal, watch } from "../lib/engine.ts"
import { defaultConfig } from "../lib/shared.ts"

function setup(options, stacks = [1000, 1000, 1000]) {
  const room = create("SAMPLE", "host", "A", { ...defaultConfig, ...options })
  for (const name of ["B", "C"]) change(room, { type: "join", key: name, name })
  change(room, {
    type: "stacks",
    key: "host",
    stacks: Object.fromEntries(room.players.map((player, i) => [player.id, stacks[i]])),
  })
  return room
}

function deal(room) {
  change(room, { type: "deal", key: "host", num: room.num })
  return room.hand
}

function act(room, kind) {
  const { seats, actor, num, seq } = room.hand
  const { key } = room.players.find((player) => player.id === seats[actor].id)
  change(room, { type: "act", key, kind, num, seq })
}

// Choose the previous button so the target gets a walk in the big blind.
// This exercises the normal command path including uncalled chips.
function walk(room, winner, cards = [12, 25]) {
  room.button = winner.id
  const hand = deal(room)
  const seat = hand.seats.find((seat) => seat.id === winner.id)
  seat.cards = cards
  while (hand.phase === "play") act(room, "fold")
  assert.equal(hand.phase, "done")
  assert.ok(seat.prize > 0)
  return seat
}

test("a sole 7–2 offsuit winner must show and collects only available chips", () => {
  const room = setup({ seven: 100 }, [1000, 65, 1000])
  const winner = walk(room, room.players[2], [5, 13])
  assert.deepEqual(
    room.players.map((player) => player.stack),
    [900, 0, 1165],
  )
  assert.deepEqual(
    room.players.map((player) => player.net),
    [-100, -65, 165],
  )
  assert.equal(room.ledger.filter((line) => line.includes("7–2")).length, 2)
  assert.equal(winner.locked, true)
  assert.deepEqual(watch(room, 1).hand.seats[2].cards, [5, 13])
  assert.throws(
    () => change(room, { type: "hide", key: "C", num: room.num, index: -1 }),
    /Required reveals/,
  )
})

for (const [game, cards] of [
  ["Hold’em", [5, 0]],
  ["Hold’em", [5, 14]],
  ["PLO4", [5, 13, 11, 23]],
]) {
  test("no bounty for " + game + " with " + cards.join(", "), () => {
    const room = setup({ game, seven: 100 })
    const winner = walk(room, room.players[2], cards)
    assert.deepEqual(
      room.players.map((player) => player.net),
      [0, -50, 50],
    )
    assert.ok(!winner.locked)
    assert.ok(!room.ledger.some((line) => line.includes("7–2")))
  })
}

test("a board tie earns neither a bounty nor a Stand Up win", () => {
  const room = setup({ stand: 100, seven: 100 })
  room.button = room.players[2].id
  const hand = deal(room)
  hand.seats[0].cards = [5, 13]
  hand.seats[1].cards = [2, 3]
  hand.seats[2].cards = [4, 6]
  hand.deck = [8, 9, 10, 11, 12]
  while (hand.phase === "play") act(room, legal(room).call ? "call" : "check")
  assert.deepEqual(
    room.players.map((player) => player.net),
    [0, 0, 0],
  )
  assert.deepEqual(
    room.standing,
    room.players.map((player) => player.id),
  )
  assert.ok(!room.ledger.some((line) => /Stand Up|7–2/.test(line)))
})

test("Stand Up counts unique winners and pays everyone once", () => {
  const room = setup({ stand: 100 })
  const [a, b, c] = room.players
  walk(room, c)
  walk(room, c)
  assert.deepEqual(room.standing, [a.id, b.id])
  walk(room, a)
  assert.deepEqual(
    room.players.map((player) => player.net),
    [150, -300, 150],
  )
  assert.equal(room.ledger.filter((line) => line.includes("Stand Up")).length, 2)
  assert.deepEqual(room.standing, [])
  assert.deepEqual(room.entrants, [])
})

test("short Stand Up payments split evenly and leave the odd chip behind", () => {
  const room = setup({ stand: 100 }, [1000, 101, 1000])
  walk(room, room.players[2])
  walk(room, room.players[0])
  assert.deepEqual(
    room.players.map((player) => player.stack),
    [1075, 1, 1025],
  )
})

test("a departure restarts Stand Up with the remaining participants", () => {
  const room = setup({ stand: 100 })
  const [a, b, c] = room.players
  walk(room, c)
  change(room, { type: "leave", key: b.key })
  // In heads-up the button posts the small blind.
  room.button = c.id
  deal(room)
  act(room, "fold")
  assert.deepEqual([a.net, b.net, c.net], [-150, -50, 200])
  assert.deepEqual(room.entrants, [])
})
