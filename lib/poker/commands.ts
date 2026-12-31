import { money, felts, decks } from "../shared.ts"
import { deal, action, draw, legal, run } from "./betting.ts"
import {
  type Room,
  log,
  funded,
  check,
  get,
  finishPending,
  type Command,
  member,
  available,
  player,
  amount,
  people,
  record,
  config,
  Invalid,
} from "./model.ts"
import { rabbitHunt } from "./settlement.ts"

function pause(room: Room, why: string) {
  const now = Date.now()
  room.remaining = Math.max(0, (room.hand?.until || room.auto) - now)
  if (room.hand) room.hand.until = 0
  room.auto = 0
  room.pause = why
  log(room, why)
}

function resume(room: Room) {
  const hand = room.hand
  if ((hand?.phase === "play" || hand?.phase === "draw") && room.next.timer)
    hand.until = Date.now() + (room.remaining || room.next.timer * 1000)
  if (hand?.phase === "done" && funded(room).length >= 2)
    room.auto = Date.now() + (room.remaining || 5000)
  room.pause = ""
  room.remaining = 0
  log(room, "Table resumed.")
}

export function tick(room: Room, key: string) {
  const hand = room.hand,
    now = Date.now(),
    host = key === room.players[0].key
  let changed = false
  const away = now - room.hostSeen > 16000
  if (host && now - room.hostSeen > 4500) {
    room.hostSeen = now
    changed = true
  }
  if (!host && away && hand && !room.pause) {
    pause(room, "Host disconnected")
    return true
  }
  if (host && room.pause === "Host disconnected") {
    resume(room)
    return true
  }
  if (room.pause) return changed
  if (host && away && hand) {
    if (hand.until) hand.until = now + room.next.timer * 1000
    if (room.auto) room.auto = now + 5000
    return true
  }
  if (hand?.until && (hand.phase === "play" || hand.phase === "draw") && now >= hand.until) {
    pause(room, "Turn expired")
    return true
  }
  if (room.auto && now >= room.auto) {
    room.auto = 0
    if (funded(room).length >= 2) deal(room)
    return true
  }
  return changed
}

function voidHand(room: Room) {
  const hand = room.hand!
  check(hand && hand.phase !== "done")
  for (const seat of hand.seats) get(room, seat).stack += seat.paid
  log(room, "Hand #" + hand.num + " voided by host · all bets refunded.")
  room.pause = ""
  room.auto = 0
  room.button = hand.lastButton
  room.progress = hand.rotationBefore
  finishPending(room)
  room.hand = null
}

export function change(room: Room, request: Command) {
  command(room, request)
  if (room.hand?.phase === "done" && !room.pause && !room.closed) {
    if (funded(room).length < 2) room.auto = 0
    else if (!room.auto) room.auto = Date.now() + 5000
  }
}

function passTurn(room: Room) {
  if (room.hand?.phase === "draw") draw(room, [])
  else action(room, legal(room).call ? "fold" : "check", 0)
}

function command(room: Room, request: Command) {
  const hand = room.hand,
    live = hand && hand.phase !== "done"
  if (request.type === "join") {
    if (room.players.some((player) => player.key === request.key)) {
      member(room, request.key)
      return
    }
    const open = available(room)
    check(open.length, "This table is full.")
    const newPlayer = player(request.key, request.name)
    newPlayer.position = request.position ?? open[0]
    newPlayer.avatar = amount(request.avatar ?? 0, 0, 8)
    check(open.includes(newPlayer.position), "That seat is taken. Pick another.")
    check(
      !people(room).some(
        (candidate) => candidate.name.toLowerCase() === newPlayer.name.toLowerCase(),
      ),
      "That name is already seated.",
    )
    room.players.push(newPlayer)
    log(room, newPlayer.name + " joined.")
    return
  }
  const sender = member(room, request.key)
  const seat = hand?.seats.find((seat) => seat.id === sender.id)
  if (request.type === "avatar") {
    sender.avatar = amount(request.avatar, 0, 8)
    return
  }
  if (request.type === "chat") {
    check(
      typeof request.text === "string" &&
        request.text.trim().length > 0 &&
        request.text.length <= 240,
      "Keep messages under 240 characters.",
    )
    room.chat.push({ name: sender.name, text: request.text.trim(), at: Date.now() })
    if (room.chat.length > 100) room.chat.shift()
    return
  }
  if (request.type === "rabbit") {
    check(
      room.next.rabbit &&
        hand?.phase === "done" &&
        hand.options.game !== "Badugi" &&
        hand.street < 3 &&
        request.num === hand.num,
      "Rabbit hunt requires a hand that ended before the river.",
    )
    rabbitHunt(room)
    return
  }
  if (request.type === "act" || request.type === "draw") {
    check(!room.pause, "The table is paused.")
    check(
      hand &&
        hand.phase === (request.type === "draw" ? "draw" : "play") &&
        hand.seats[hand.actor] === seat &&
        request.num === hand.num &&
        request.seq === hand.seq,
      "The turn has changed.",
    )
    if (request.type === "draw") draw(room, request.choices)
    else action(room, request.kind, request.target)
    return
  }
  if (request.type === "show" || request.type === "hide") {
    check(hand && seat && request.num === hand.num, "These cards aren’t in play.")
    // A delayed reveal must never expose a replacement in the same slot.
    if (hand.options.game === "Badugi") check(request.seq === hand.seq, "The draw has changed.")
    amount(request.index, -1, seat.cards.length - 1)
    const visible = request.type === "show"
    check(visible || !seat.locked, "Required reveals stay visible.")
    if (request.index === -1) seat.shown.fill(visible)
    else seat.shown[request.index] = visible
    log(
      room,
      sender.name +
        (visible ? " showed " : " hid ") +
        (request.index === -1 ? "their cards." : "a card."),
    )
    return
  }
  if (request.type === "sit") {
    sender.sit = !sender.sit
    log(room, sender.name + (sender.sit ? " will sit out." : " is back."))
    return
  }
  const host = sender === room.players[0]
  check(host || request.type === "leave", "Only the host can do that.")
  if (request.type === "kick" || request.type === "leave") {
    const target =
      request.type === "leave"
        ? sender
        : people(room).find((candidate) => candidate.id === request.id)
    check(target && target !== room.players[0], "The host must end the table or transfer hosting.")
    if (
      request.type === "kick" &&
      live &&
      request.kind !== "now" &&
      hand.seats.some((seat) => seat.id === target.id)
    ) {
      target.kicking = !target.kicking
      log(room, target.name + (target.kicking ? " will be removed after the hand." : " will stay."))
      return
    }
    target.gone = true
    log(room, target.name + (request.type === "leave" ? " left." : " was removed by the host."))
    if (hand && hand.actor >= 0 && hand.seats[hand.actor].id === target.id) {
      if (room.pause === "Turn expired") room.pause = ""
      passTurn(room)
    }
    return
  }
  if (request.type === "stacks") {
    check(request.stacks && typeof request.stacks === "object")
    for (const [id, stack] of Object.entries(request.stacks)) {
      const targetPlayer = people(room).find((candidate) => candidate.id === id)
      check(targetPlayer, "Player left the table.")
      amount(stack, 0)
      if (live && hand.seats.some((seat) => seat.id === id)) {
        targetPlayer.queued = stack
        log(room, "Host queued " + money(stack) + " for " + targetPlayer.name + " after this hand.")
        continue
      }
      if (targetPlayer.stack !== stack)
        record(
          room,
          "Host set " +
            targetPlayer.name +
            " · " +
            money(targetPlayer.stack) +
            " to " +
            money(stack),
        )
      targetPlayer.stack = stack
    }
    return
  }
  if (request.type === "appearance") {
    const felt = amount(request.felt!, 0, felts.length - 1)
    const deckStyle = amount(request.deckStyle!, 0, decks.length - 1)
    room.felt = felt
    room.deckStyle = deckStyle
    return
  }
  if (request.type === "config") {
    const opts = config(request.config)
    if (
      opts.orbit !== room.next.orbit ||
      opts.game !== room.next.game ||
      opts.every !== room.next.every ||
      String(opts.mix) !== String(room.next.mix)
    )
      room.progress = 0
    if (!opts.stand && !live) {
      room.entrants = []
      room.standing = []
    }
    if (
      hand &&
      (hand.phase === "play" || hand.phase === "draw") &&
      !room.pause &&
      room.next.timer !== opts.timer
    )
      hand.until = opts.timer ? Date.now() + opts.timer * 1000 : 0
    room.next = opts
    rabbitHunt(room)
    log(room, "Table updated · " + opts.game + " · " + money(opts.sb) + " / " + money(opts.bb))
    return
  }
  if (request.type === "pause") {
    if (room.pause) resume(room)
    else pause(room, "Paused by host")
    return
  }
  if (request.type === "timeout") {
    check(
      hand && room.pause === "Turn expired" && hand.seq === request.seq && hand.num === request.num,
    )
    room.pause = ""
    passTurn(room)
    return
  }
  if (request.type === "deal") {
    check(!room.pause, "Resume the table first.")
    check(request.num === room.num, "The table has changed.")
    deal(room)
    return
  }
  if (request.type === "close") {
    if (live) voidHand(room)
    room.closed = true
    return
  }
  check(hand && request.num === hand.num, "The hand has changed.")
  if (request.type === "void") {
    voidHand(room)
    return
  }
  if (request.type === "run") {
    check(!room.pause)
    run(room, request.target, request.choices)
    return
  }
  throw new Invalid("Unknown command.")
}
