import assert from "node:assert/strict"
import { test } from "node:test"
import { bjChange, bjView, newTable, total } from "../lib/blackjack.ts"

// Fisher–Yates chooses the top of the shoe first. Pick each requested rank
// from a different deck so earlier swaps cannot disturb the next draw.
function round(t, ranks, bet = 100) {
  const table = newTable()
  const act = (key, type, fields = {}) => bjChange(table, { key, type, ...fields })
  const player = (type, fields) => act("guest", type, fields)
  const dealer = (type, fields) => act("dealer", type, fields)
  dealer("dealer", { name: "Dealer" })
  player("player", { name: "Guest" })
  const draws = [...ranks].map((rank, i) => "23456789TJQKA".indexOf(rank) + i * 52)
  assert.ok(draws.length <= 6 && draws.every((card) => card >= 0 && card < 306))
  t.mock.method(crypto, "getRandomValues", (buffer) => {
    buffer[0] = draws.shift() ?? 0
    return buffer
  })
  player("bet", { amount: bet })
  dealer("deal")
  return { table, player, dealer, seat: table.seats[0] }
}

test("aces count as one only when needed, including multiple soft aces", () => {
  assert.equal(total([12, 25, 7]), 21)
  assert.equal(total([12, 25, 7, 8]), 21)
  assert.equal(total([12, 25, 7, 8, 0]), 23)
})

// Draw order is player, dealer, player, dealer, then hits.
for (const [ranks, action, result, net] of [
  ["ATK7", null, "Blackjack", 153],
  ["AATK", null, "Push", 0],
  ["9ATK", null, "Lost", -102],
  ["T979", "stand", "Lost", -102],
  ["T879", "stand", "Push", 0],
  ["TAA6", null, "Blackjack", 153],
  ["TA86", "stand", "Won", 102],
  ["T967K", "hit", "Bust", -102],
  ["596T7", "double", "Lost", -204],
  ["596TT", "double", "Won", 204],
]) {
  test("blackjack payout " + ranks + " " + (action ?? "on deal"), (t) => {
    const { seat, table, player, dealer } = round(t, ranks, 102)
    if (action) player(action)
    assert.equal(table.phase, "result")
    assert.equal(seat.hands[0].result, result)
    assert.equal(seat.hands[0].net, net)
    assert.equal(seat.chips, 10000 + net)
    assert.equal(table.houseNet, -net)
    assert.equal(table.shoe.length, 0)
    assert.throws(() => player("next"))
    dealer("next")
    assert.equal(table.phase, "bets")
    assert.equal(seat.chips, 10000 + net)
    assert.deepEqual(seat.hands, [])
  })
}

test("only the dealer draws below 17 and a dealer bust pays the player", (t) => {
  const { table, player, dealer, seat } = round(t, "T676K")
  assert.equal(table.shoe.length, 308)
  for (const key of ["dealer", "guest", "spectator"]) {
    const visible = bjView(table, key, 42)
    assert.deepEqual(visible.house, [4, -1])
    assert.ok(!("shoe" in visible))
    assert.ok(!("key" in visible.dealer) && !("key" in visible.seats[0]))
  }
  assert.throws(() => dealer("draw"))
  player("stand")
  assert.equal(table.phase, "dealer")
  assert.deepEqual(bjView(table, "guest", 43).house, [4, 4])
  assert.throws(() => player("draw"))
  dealer("draw")
  assert.equal(seat.chips, 10100)
  assert.equal(table.houseNet, -100)
  assert.throws(() => dealer("draw"))
})

test("split aces get one card apiece and 21 pays even money", (t) => {
  const { player, table, seat } = round(t, "ATA8K7")
  player("split")
  assert.equal(table.phase, "result")
  assert.deepEqual(
    seat.hands.map((hand) => [hand.cards.length, hand.net]),
    [
      [2, 100],
      [2, 0],
    ],
  )
  assert.equal(seat.chips, 10100)
  assert.equal(table.houseNet, -100)
})

test("split hands play in order, cannot resplit and settle independently", (t) => {
  const { player, table, seat } = round(t, "8T898T")
  player("split")
  assert.equal(seat.chips, 9800)
  assert.throws(() => player("split"), /Cannot split/)
  player("stand")
  assert.equal(table.index, 1)
  player("stand")
  assert.deepEqual(
    seat.hands.map((hand) => hand.net),
    [-100, -100],
  )
  assert.equal(seat.chips, 9800)
  assert.equal(table.houseNet, 200)
})

test("all-in wagers cannot double or split and active seats cannot leave", (t) => {
  const { player, dealer, seat } = round(t, "8T88", 10000)
  for (const move of ["double", "split", "leave"]) assert.throws(() => player(move))
  assert.throws(() => dealer("leave"))
  assert.equal(seat.chips, 0)
  assert.equal(seat.hands[0].bet, 10000)
})

test("dealer timeout refunds both split bets before reopening", (t) => {
  const { table, player, seat } = round(t, "8T8923")
  player("split")
  bjChange(table, { type: "sync", key: "" }, table.dealer.seen + 90001)
  assert.equal(table.dealer, null)
  assert.equal(seat.chips, 10000)
  assert.deepEqual(seat.hands, [])
  assert.equal(table.phase, "bets")
})

test("dealer permissions, stack limits and two-cent wager increments", () => {
  const table = newTable()
  bjChange(table, { key: "player", type: "player", name: "Player" })
  bjChange(table, { key: "dealer", type: "dealer", name: "Dealer" })
  const id = table.seats[0].id
  for (const amount of [-2, 1, 1.5, 10002])
    assert.throws(() => bjChange(table, { key: "player", type: "bet", amount }))
  assert.throws(() => bjChange(table, { key: "player", type: "stack", id, amount: 50 }))
  assert.throws(() => bjChange(table, { key: "dealer", type: "bet", amount: 2 }))
  bjChange(table, { key: "dealer", type: "stack", id, amount: 50 })
  bjChange(table, { key: "player", type: "bet", amount: 50 })
  assert.throws(() => bjChange(table, { key: "player", type: "deal" }))
  assert.equal(table.seats[0].bet, 50)
})
