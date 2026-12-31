import assert from "node:assert/strict"
import { change, create, legal } from "../lib/engine.ts"
import { defaultConfig } from "../lib/shared.ts"
export const cards = (text) =>
  text.split(" ").map((token) => "23456789TJQKA".indexOf(token[0]) + 13 * "shdc".indexOf(token[1]))
export function table(count = 2, options = {}, stack = 10000) {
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
export function turn(room, fields = {}) {
  const { num, seq, actor, seats } = room.hand
  const key = room.players.find((player) => player.id === seats[actor].id).key
  return { num, seq, key, ...fields }
}
export function bet(room, kind = legal(room).call ? "call" : "check", target) {
  change(room, turn(room, { type: "act", kind, target }))
}
export function draw(room, choices = []) {
  change(room, turn(room, { type: "draw", choices }))
}
export function checkRound(room) {
  for (let steps = 0; room.hand.phase === "play"; steps++) {
    assert.ok(steps < 7)
    bet(room)
  }
}
