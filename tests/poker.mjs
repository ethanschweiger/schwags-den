import assert from "node:assert/strict"
import { test } from "node:test"
import { best, describe, score, unit, shuffle } from "../lib/cards.ts"
import { change, create, view, legal, settle, tick } from "../lib/engine.ts"
import { games, boardGames, defaultConfig, capacity } from "../lib/shared.ts"
const cards = (s) =>
  s.split(" ").map((t) => "23456789TJQKA".indexOf(t[0]) + 13 * "shdc".indexOf(t[1]))
test("exhaustive five-card categories and distinct tie-break ranks", () => {
  const amounts = Array(9).fill(0),
    ranks = new Set()
  for (let a = 0; a < 48; a++)
    for (let b = a + 1; b < 49; b++)
      for (let c = b + 1; c < 50; c++)
        for (let d = c + 1; d < 51; d++)
          for (let e = d + 1; e < 52; e++) {
            const n = score([a, b, c, d, e])
            amounts[Math.floor(n / unit)]++
            ranks.add(n)
          }
  assert.deepEqual(amounts, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40])
  assert.equal(ranks.size, 7462)
})
test("board-only royals, one-card flushes, Omaha restrictions, wheels, kickers", () => {
  const b = cards("As Ks Qs Js Ts")
  assert.equal(describe(cards("2c 2d"), b), "Royal flush")
  for (const n of [4, 5, 6]) {
    const hole = cards("2c 2d 3c 4h 5h 7d").slice(0, n)
    assert.equal(describe(hole, b), "Pair of Twos")
  }
  assert.equal(describe(cards("As 3d"), cards("2s 4s 5s Ks 6d")), "Flush · Ace high")
  assert.equal(describe(cards("As 3d Jh Qd"), cards("2s 4s 5s Ks 6d")), "Straight · Five high")
  assert.equal(describe(cards("As 2s 3s 4s"), cards("5s Ks 7s")), "Flush · Ace high")
  assert.equal(describe(cards("As 2h"), cards("3c 4d 5c")), "Straight · Five high")
  assert.equal(describe(cards("Ac Ah"), cards("Ad 8c 8s 9d 9s")), "Full house · Aces over Nines")
  assert.ok(
    best(cards("As Ks"), cards("Ad 6s 5h 2h 9c")) > best(cards("Ah Qh"), cards("Ad 6s 5h 2h 9c")),
  )
})
function setup(opts = {}, n = 3) {
  const r = create("ABC123", "secret0", "A", { ...defaultConfig, ...opts })
  for (let i = 1; i < n; i++) change(r, { type: "join", key: "secret" + i, name: "P" + i })
  change(r, {
    type: "stacks",
    key: "secret0",
    stacks: Object.fromEntries(r.players.map((p) => [p.id, 10000])),
  })
  change(r, { type: "deal", key: "secret0", num: r.num })
  return r
}
function move(r, kind, target) {
  const h = r.hand,
    p = r.players.find((p) => p.id === h.seats[h.actor].id)
  change(r, { type: "act", key: p.key, num: h.num, seq: h.seq, kind, target })
}
test("heads up blinds, invalid action guards, voluntary reveals and host privacy", () => {
  const r = setup({}, 2),
    h = r.hand
  assert.equal(h.actor, 0)
  assert.equal(h.seats[0].bet, 50)
  const p = r.players[1],
    v = view(r, p.key, 1),
    other = v.hand.seats.find((s) => s.id !== p.id)
  assert.deepEqual(other.cards, [-1, -1])
  assert.equal(JSON.stringify(v).includes("secret"), false)
  assert.ok(!("deck" in v.hand))
  assert.throws(() => change(r, { type: "void", key: p.key, num: 1 }))
  assert.throws(() => move(r, "check"))
  change(r, { type: "show", key: r.players[0].key, num: 1, index: 0 })
  assert.deepEqual(view(r, p.key, 2).hand.seats.find((s) => s.id !== p.id).cards, [
    h.seats.find((s) => s.id !== p.id).cards[0],
    -1,
  ])
  move(r, "call")
  move(r, "check")
  assert.equal(h.actor, 1)
  assert.equal(h.street, 1)
  move(r, "raise", 100)
  move(r, "fold")
  assert.equal(h.phase, "done")
  assert.equal(h.seats[1].refund, 100)
  assert.equal(h.seats[1].prize, 200)
  assert.equal(r.players[0].net + r.players[1].net, 0)
})
test("pot-limit and void refund", () => {
  const r = setup({ game: "PLO5" })
  assert.equal(legal(r).max, 350)
  assert.throws(() => move(r, "raise", 351))
  move(r, "raise", 350)
  assert.equal(legal(r).max, 1150)
  change(r, { type: "void", num: 1, key: "secret0" })
  assert.ok(r.players.every((p) => p.stack === 10000 && p.net === 0 && !p.hands))
})
test("host-only run twice, side-pot separation, privacy at showdown", () => {
  const r = setup()
  const h = r.hand
  for (const [i, s] of h.seats.entries()) {
    const x = r.players.find((p) => p.id === s.id)
    x.stack = [10000, 2000, 6800][i] - s.paid
  }
  h.before = 18800
  move(r, "raise", 10000)
  move(r, "call")
  move(r, "call")
  assert.equal(h.phase, "run")
  assert.throws(() => change(r, { type: "run", target: 2, key: "secret1", num: 1 }))
  change(r, { type: "run", target: 2, key: "secret0", num: 1 })
  assert.equal(h.phase, "done")
  assert.equal(h.boards.length, 2)
  assert.equal(h.seats[0].refund, 3200)
  assert.equal(h.summary.length, 4)
  assert.ok(view(r, "secret0", 1).hand.seats.every((s) => !s.prize || s.cards.every((c) => c >= 0)))
  assert.equal(new Set([...h.boards.flat(), ...h.seats.flatMap((s) => s.cards)]).size, 16)
})
test("split pot odd chip left of button, short all-in does not reopen", () => {
  const r = setup()
  const h = r.hand
  const p = r.players.find((p) => p.id === h.seats[2].id)
  p.stack = 250
  h.before = 20350
  move(r, "raise", 300)
  move(r, "call")
  move(r, "raise", 350)
  assert.equal(legal(r).raise, false)
  const t = setup()
  for (const s of t.hand.seats) {
    const q = t.players.find((p) => p.id === s.id)
    q.stack = 9899
    s.paid = 101
  }
  t.hand.seats[0].fold = true
  t.hand.boards = [cards("As Ks Qs Js Ts")]
  settle(t)
  assert.deepEqual(
    t.hand.seats.map((s) => s.prize),
    [0, 152, 151],
  )
})
test("randomized legal hands, including bomb pots, chip conservation and double runouts", () => {
  for (let k = 0; k < 320; k++) {
    const game = games[k % 4],
      bomb = k % 3 === 0
    const r = setup(
      { game, bomb, double: k % 2 === 1, ante: 300, timer: 10 },
      2 + (k % (capacity({ game }) - 1)),
    )
    let count = 0
    while (r.hand.phase === "play") {
      assert.ok(count++ < 200)
      const a = legal(r),
        choice = Math.random()
      if (a.raise && choice < 0.34) move(r, "raise", choice < 0.2 ? a.max : a.min)
      else if (a.call && choice > 0.83) move(r, "fold")
      else move(r, a.call ? "call" : "check")
    }
    if (r.hand.phase === "run") change(r, { type: "run", key: "secret0", num: 1, target: 2 })
    assert.equal(r.hand.phase, "done")
    assert.equal(
      r.players.reduce((n, p) => n + p.net, 0),
      0,
    )
    assert.equal(new Set(shuffle()).size, 52)
  }
})

test("voluntary reveals toggle individually and together, required winners stay shown", () => {
  for (const game of games) {
    const r = setup({ game }, 2)
    const key = "secret0",
      id = r.players[0].id
    const other = () => view(r, "secret1", 1).hand.seats.find((s) => s.id === id).cards
    const reveal = (type, index) => change(r, { type, key, num: 1, seq: r.hand.seq, index })
    reveal("show", 0)
    assert.ok(other()[0] >= 0)
    reveal("hide", 0)
    assert.ok(other().every((x) => x === -1))
    reveal("show", -1)
    reveal("hide", 1)
    assert.equal(other().filter((x) => x === -1).length, 1)
    reveal("hide", -1)
    assert.ok(other().every((x) => x === -1))
    while (r.hand.phase !== "done") {
      if (r.hand.phase === "draw") {
        const { seats, actor, num, seq } = r.hand
        const player = r.players.find((player) => player.id === seats[actor].id)
        change(r, { type: "draw", choices: [], key: player.key, num, seq })
      } else move(r, legal(r).call ? "call" : "check")
    }
    const winner = r.hand.seats.find((s) => s.prize > 0)
    assert.throws(
      () =>
        change(r, {
          type: "hide",
          seq: r.hand.seq,
          key: r.players.find((p) => p.id === winner.id).key,
          num: 1,
          index: 0,
        }),
      /Required/,
    )
  }
})
test("sit-out can be canceled and never interrupts the current hand", () => {
  const r = setup({}, 2),
    h = r.hand
  const key = r.players.find((p) => p.id === h.seats[h.actor].id).key
  const toggle = () => change(r, { type: "sit", key })
  toggle()
  toggle()
  assert.equal(r.players.find((p) => p.key === key).sit, false)
  toggle()
  move(r, "call")
  move(r, "check")
  move(r, "raise", 100)
  move(r, "fold")
  assert.equal(h.phase, "done")
  assert.equal(r.auto, 0)
  assert.throws(() => change(r, { type: "deal", num: r.num, key: "secret0" }))
  toggle()
  assert.ok(r.auto > Date.now())
  r.auto = Date.now() - 1
  tick(r, "secret0")
  assert.equal(r.num, 2)
  assert.equal(r.hand.seats.length, 2)
})
test("active player count gates auto deal without overriding manual pause", () => {
  const r = setup({}, 2)
  move(r, "fold")
  assert.ok(r.auto)
  const sit = () => change(r, { type: "sit", key: "secret1" })
  const pause = () => change(r, { type: "pause", key: "secret0" })
  sit()
  assert.equal(r.auto, 0)
  pause()
  sit()
  assert.equal(r.auto, 0)
  assert.ok(r.pause)
  pause()
  assert.ok(r.auto)
  change(r, { type: "stacks", key: "secret0", stacks: { [r.players[1].id]: 0 } })
  assert.equal(r.auto, 0)
})
test("clients receive distinct public action sound cues", () => {
  const r = setup({}, 2)
  for (const [kind, target, sound] of [
    ["call", 0, "call"],
    ["check", 0, "check"],
    ["raise", 100, "bet"],
    ["raise", 300, "raise"],
    ["raise", 9900, "allin"],
    ["fold", 0, "fold"],
  ]) {
    move(r, kind, target)
    for (const p of r.players) assert.equal(view(r, p.key, 1).hand.sound, sound)
  }
})

test("only host changes shared themes without touching the current hand", () => {
  const r = setup(),
    hand = JSON.stringify(r.hand)
  const cmd = { type: "appearance", felt: 4, deckStyle: 2 }
  assert.throws(() => change(r, { ...cmd, key: "secret1" }))
  assert.throws(() => change(r, { ...cmd, key: "secret0", deckStyle: 99 }))
  change(r, { ...cmd, key: "secret0" })
  const guest = view(r, "secret1", 1)
  assert.equal(guest.felt, 4)
  assert.equal(guest.deckStyle, 2)
  assert.equal(JSON.stringify(r.hand), hand)
  change(r, { type: "config", key: "secret0", config: defaultConfig })
  assert.equal(r.felt, 4)
  assert.equal(r.deckStyle, 2)
})

test("table net ledger outlives departures without disclosing private stats", () => {
  const r = setup({}, 4)
  while (r.hand.phase === "play") move(r, "fold")
  const before = view(r, "secret3", 1).netLedger
  assert.ok(before.some((p) => p.net !== 0))
  change(r, { type: "leave", key: "secret1" })
  change(r, { type: "kick", key: "secret0", id: r.players[2].id })
  change(r, { type: "stacks", key: "secret0", stacks: { [r.players[0].id]: 20000 } })
  change(r, { type: "deal", key: "secret0", num: r.num })
  const guest = view(JSON.parse(JSON.stringify(r)), "secret3", 2)
  assert.equal(guest.players.length, 2)
  assert.equal(guest.players.find((p) => p.id === guest.host).stats, null)
  assert.deepEqual(
    guest.netLedger,
    before.map((p, i) => ({ ...p, gone: i === 1 || i === 2 })),
  )
  assert.deepEqual(guest.netLedger, view(r, "secret0", 2).netLedger)
  assert.equal(
    guest.netLedger.reduce((sum, p) => sum + p.net, 0),
    0,
  )
  for (const p of guest.netLedger)
    assert.deepEqual(Object.keys(p).sort(), ["gone", "id", "name", "net"])
})

test("automatic rabbit hunt uses real unplayed deck in order, preserves payouts and actual hand labels", () => {
  for (const game of boardGames)
    for (const double of [false, true])
      for (const street of [0, 1, 2, 3]) {
        if (double && !street) continue
        const r = setup({ game, bomb: double, double, rabbit: true }, 2)
        const h = r.hand
        while (h.street < street) move(r, legal(r).call ? "call" : "check")
        const other = structuredClone(r)
        other.next.rabbit = false
        const full = structuredClone(r)
        while (full.hand.phase === "play") move(full, legal(full).call ? "call" : "check")
        const f = view(r, "secret0", 1)
        assert.equal(f.hand.rabbit, false)
        move(r, "fold")
        move(other, "fold")
        assert.deepEqual(h.boards, full.hand.boards)
        assert.deepEqual(r.players, other.players)
        assert.equal(h.rabbit, street !== 3)
        assert.equal(r.history[0].includes("Rabbit hunt"), street !== 3)
        for (const key of ["secret0", "secret1"]) {
          const v = view(r, key, 2).hand
          assert.deepEqual(v.boards, h.boards)
          assert.deepEqual(v.seats, view(other, key, 2).hand.seats)
        }
        if (street < 3) {
          assert.equal(other.hand.rabbit, false)
          change(other, { key: "secret0", type: "config", config: r.next })
          assert.deepEqual(other.hand.boards, full.hand.boards)
        }
      }
})

test("heads-up PLO bomb pots below one big blind allow both players to open and reraise", () => {
  for (const game of boardGames.slice(1))
    for (const double of [false, true]) {
      const r = setup({ game, bb: 100, ante: 40, bombEvery: 1, double }, 3)
      assert.equal(legal(r).min, 100)
      assert.equal(legal(r).max, 120)
      move(r, "fold")
      move(r, "fold")
      const busted = r.players[2]
      change(r, { type: "stacks", key: "secret0", stacks: { [busted.id]: 0 } })
      r.auto = Date.now() - 1
      tick(r, "secret0")
      assert.equal(r.hand.seats.length, 2)
      assert.equal(r.hand.street, 1)
      for (let pos = 0; pos < 2; pos++) {
        const a = legal(r)
        assert.ok(a.raise)
        assert.equal(a.min, 80)
        assert.equal(a.max, 80)
        assert.throws(() => move(r, "raise", 81))
        if (pos === 0) move(r, "check")
      }
      move(r, "raise", 80)
      assert.equal(legal(r).min, 160)
      assert.equal(legal(r).max, 320)
      assert.ok(legal(r).raise)
      move(r, "raise", 160)
      move(r, "call")
      assert.equal(r.hand.street, 2)
      assert.equal(legal(r).min, 100)
      assert.equal(legal(r).max, 400)
    }
})
test("tiny PLO pots and normal heads-up blinds retain legal sizing", () => {
  const r = setup({ game: "PLO6", bomb: true, ante: 1 }, 2)
  move(r, "raise", 2)
  move(r, "raise", 4)
  move(r, "call")
  assert.equal(legal(r).max, 10)
  assert.equal(legal(r).min, 10)
  const normal = setup({ game: "PLO6" }, 2)
  assert.equal(legal(normal).min, 200)
  assert.equal(legal(normal).max, 300)
  const nl = setup({ game: games[0], bomb: true, ante: 40 }, 2)
  assert.equal(legal(nl).min, 100)
})
