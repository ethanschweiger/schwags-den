import { test } from "node:test"
import assert from "node:assert/strict"
import { badugi } from "../lib/poker/badugi.ts"
import { change, create, legal, tick, view, watch } from "../lib/engine.ts"
import { defaultConfig, games } from "../lib/shared.ts"

const cards = (text) =>
  text.split(" ").map((token) => "23456789TJQKA".indexOf(token[0]) + 13 * "shdc".indexOf(token[1]))
const score = (text) => badugi(cards(text)).score

test("Badugi maximizes length before comparing ace-low ranks, with no suit tiebreak", () => {
  assert.equal(badugi(cards("As 2h 3d 4c")).description, "Badugi · 4-3-2-A")
  assert.equal(score("As 2h 3d 4c"), score("2s 3h 4d Ac"))
  assert.ok(score("Ks Qh Jd Tc") > score("As 2h 3d Ah"))
  assert.ok(score("As 5h 3d 4c") > score("2s 5h 3d 4c"))
  assert.ok(score("As 2h 4d 8c") < score("4s 5h 6d 7c"))
  assert.ok(score("As 2h 3d 3h") > score("As 2s Ah 2h"))
  assert.ok(score("As 2s Ah 2h") > score("As 2s 3s 4s"))
  assert.equal(badugi(cards("2s 2h 2d 2c")).description, "1-card low · 2")
  // Keeping the ace of spades would block both the two and the ace of hearts.
  assert.equal(badugi(cards("As 2s Ah 3d")).description, "3-card low · 3-2-A")
})

function table(count = 2, options = {}, stack = 10000) {
  const room = create("TEST23", "host", "Host", { ...defaultConfig, game: "Badugi", ...options })
  for (let index = 1; index < count; index++)
    change(room, { type: "join", key: "guest" + index, name: "Guest" + index })
  change(room, {
    type: "stacks",
    key: "host",
    stacks: Object.fromEntries(room.players.map((player) => [player.id, stack])),
  })
  change(room, { type: "deal", num: 0, key: "host" })
  return room
}
function turn(room, fields = {}) {
  const { num, seq, actor, seats } = room.hand
  const key = room.players.find((player) => player.id === seats[actor].id).key
  return { num, seq, key, ...fields }
}
function bet(room, kind = legal(room).call ? "call" : "check", target) {
  change(room, turn(room, { type: "act", kind, target }))
}
function draw(room, choices = []) {
  change(room, turn(room, { type: "draw", choices }))
}
function checkRound(room) {
  for (let steps = 0; room.hand.phase === "play"; steps++) {
    assert.ok(steps < 7)
    bet(room)
  }
}

test("pot limits, button order, three draws, four betting rounds and a tied showdown", () => {
  const room = table()
  const hand = room.hand
  assert.equal(hand.actor, 0)
  assert.equal(legal(room).max, 300)
  assert.throws(() => bet(room, "raise", 301))
  assert.throws(() => draw(room))
  hand.seats[0].cards = cards("As 2h 3d 4c")
  hand.seats[1].cards = cards("Ah 2d 3c 4s")
  checkRound(room)
  for (let street = 1; street <= 3; street++) {
    assert.equal(hand.phase, "draw")
    assert.equal(hand.street, street)
    assert.equal(hand.actor, 1)
    draw(room)
    assert.equal(hand.actor, 0)
    draw(room)
    assert.equal(hand.phase, "play")
    assert.equal(hand.actor, 1)
    assert.equal(legal(room).max, 200)
    checkRound(room)
  }
  assert.equal(hand.phase, "done")
  assert.deepEqual(hand.boards, [])
  assert.deepEqual(
    hand.seats.map((seat) => seat.prize),
    [100, 100],
  )
  assert.ok(hand.seats.every((seat) => seat.locked))
  assert.match(room.history[0], /Badugi · 4-3-2-A/)
})

test("draws validate the turn and choices, keep replacements private and survive a reconnect", () => {
  const room = table(3)
  checkRound(room)
  const hand = room.hand,
    seat = hand.seats[1],
    before = seat.cards.slice()
  const request = turn(room, { type: "draw", choices: [0, 2] })
  assert.equal(view(room, request.key, 1).hand.legal, null)
  for (const choices of [[0, 0], [-1], [4], [1.5], ["0"], null, {}, [0, 1, 2, 3, 4]])
    assert.throws(() => draw(room, choices))
  assert.throws(() =>
    change(room, {
      ...request,
      key: room.players.find((player) => player.key !== request.key).key,
    }),
  )
  assert.throws(() => change(room, { ...request, num: 0 }))
  assert.throws(() => bet(room, "check"))
  assert.deepEqual(seat.cards, before)
  const reveal = turn(room, { type: "show", index: 0 })
  change(room, reveal)
  change(room, request)
  assert.throws(() => change(room, request))
  assert.throws(() => change(room, reveal))
  const other = watch(room, 2).hand
  assert.deepEqual(other.seats[1].cards, [-1, -1, -1, -1])
  assert.equal(other.seats[1].label, "Drew 2")
  assert.ok(!("discards" in other) && !("deck" in other))
  assert.deepEqual(other.seats[1].descriptions, [])
  const mine = view(JSON.parse(JSON.stringify(room)), request.key, 3).hand.seats[1]
  for (let index = 0; index < 4; index++)
    assert.equal(mine.cards[index] !== before[index], index % 2 === 0)
  assert.equal(mine.descriptions[0], badugi(mine.cards).description)
  assert.ok(!JSON.stringify(room.log).includes("♠"))
})

test("six players can redraw all four cards three times without duplicates or same-round recycling", () => {
  const room = table(6)
  const hand = room.hand
  for (let street = 1; street <= 3; street++) {
    checkRound(room)
    const unavailable = new Set(hand.seats.flatMap((seat) => seat.cards))
    for (const actor of [1, 2, 3, 4, 5, 0]) {
      assert.equal(hand.actor, actor)
      draw(room, [0, 1, 2, 3])
      assert.ok(hand.seats[actor].cards.every((card) => !unavailable.has(card)))
      const deck = [
        ...hand.deck,
        ...hand.discards.previous,
        ...hand.discards.current,
        ...hand.seats.flatMap((seat) => seat.cards),
      ]
      assert.deepEqual(
        deck.sort((a, b) => a - b),
        Array.from({ length: 52 }, (_, index) => index),
      )
    }
  }
  checkRound(room)
  assert.equal(hand.phase, "done")
  assert.equal(
    room.players.reduce((sum, player) => sum + player.stack, 0),
    60000,
  )
})

test("all-ins still draw and compete for eligible side pots without a board runout", () => {
  const room = table(3, {}, 300)
  const hand = room.hand
  room.players.find((player) => player.id === hand.seats[2].id).stack = 0
  hand.before = 700
  hand.seats[0].cards = cards("Ks Qh Jd Tc")
  hand.seats[1].cards = cards("Ah 2c 3s 6d")
  hand.seats[2].cards = cards("As 2h 3d 4c")
  bet(room, "raise", 300)
  bet(room)
  assert.throws(() => change(room, { type: "run", num: 1, key: "host", target: 2 }))
  for (let index = 0; index < 9; index++) {
    assert.equal(hand.phase, "draw")
    assert.equal(hand.actor, (index + 1) % 3)
    draw(room)
  }
  assert.equal(hand.phase, "done")
  assert.deepEqual(
    hand.seats.map((seat) => seat.prize),
    [0, 400, 300],
  )
})

test("folded seats skip draws, timer resolution stands pat and void refunds the hand", () => {
  const room = table(3, { timer: 10 })
  bet(room, "fold")
  checkRound(room)
  const hand = room.hand
  assert.equal(hand.actor, 1)
  const before = hand.seats[1].cards.slice()
  hand.until = Date.now() - 1
  tick(room, "host")
  assert.equal(room.pause, "Turn expired")
  assert.throws(() => draw(room))
  change(room, { ...turn(room), key: "host", type: "timeout" })
  assert.deepEqual(hand.seats[1].cards, before)
  assert.equal(hand.actor, 2)
  draw(room, [2])
  assert.equal(hand.phase, "play")
  change(room, { type: "void", key: "host", num: 1 })
  assert.ok(room.players.every((player) => player.stack === 10000))
})

test("mixed rotation skips board features on Badugi and keeps them for the next community game", () => {
  const room = table(2, {
    mix: ["Badugi", ...games.filter((game) => game !== "Badugi")],
    bombEvery: 1,
    double: true,
    rabbit: true,
  })
  assert.equal(room.hand.bomb, false)
  bet(room, "fold")
  assert.equal(room.hand.rabbit, false)
  assert.ok(room.hand.seats.every((seat) => !seat.shown.some(Boolean)))
  assert.throws(() => change(room, { type: "rabbit", key: "host", num: 1 }))
  change(room, { type: "deal", key: "host", num: 1 })
  assert.equal(room.hand.options.game, "Hold’em")
  assert.equal(room.hand.bomb, true)
  assert.equal(room.hand.boards.length, 2)
})

test("only the host can switch a saved Hold’em table to Badugi and changes start next hand", () => {
  const room = JSON.parse(JSON.stringify(table(2, { game: "Hold’em" })))
  const config = { ...room.next, game: "Badugi" }
  assert.throws(() => change(room, { type: "config", key: "guest1", config }), /Only the host/)
  change(room, { type: "config", key: "host", config })
  assert.equal(room.hand.options.game, "Hold’em")
  assert.equal(room.hand.seats[0].cards.length, 2)
  bet(room, "fold")
  change(room, { type: "deal", num: room.num, key: "host" })
  assert.equal(room.hand.options.game, "Badugi")
  assert.equal(room.hand.seats[0].cards.length, 4)
  checkRound(room)
  change(room, { type: "config", key: "host", config: { ...config, game: "PLO4" } })
  assert.equal(room.hand.phase, "draw")
  assert.equal(room.hand.options.game, "Badugi")
  for (let round = 1; round <= 3; round++) {
    draw(room)
    draw(room)
    checkRound(room)
  }
  assert.equal(room.hand.phase, "done")
  change(room, { type: "deal", num: room.num, key: "host" })
  assert.equal(room.hand.options.game, "PLO4")
  assert.deepEqual(room.hand.boards, [[]])
  assert.equal(room.players.length, 2)
})
