import { money, felts, decks } from "../shared.ts"
import { deal, action, legal, run } from "./betting.ts"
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

function pause(r: Room, why: string) {
  const now = Date.now()
  r.remaining = Math.max(0, (r.hand?.until || r.auto) - now)
  if (r.hand) r.hand.until = 0
  r.auto = 0
  r.pause = why
  log(r, why)
}

function resume(r: Room) {
  const h = r.hand
  if (h?.phase === "play" && r.next.timer)
    h.until = Date.now() + (r.remaining || r.next.timer * 1000)
  if (h?.phase === "done" && funded(r).length >= 2) r.auto = Date.now() + (r.remaining || 5000)
  r.pause = ""
  r.remaining = 0
  log(r, "Table resumed.")
}

export function tick(r: Room, key: string) {
  const h = r.hand,
    now = Date.now(),
    host = key === r.players[0].key
  let changed = false
  const away = now - r.hostSeen > 16000
  if (host && now - r.hostSeen > 4500) {
    r.hostSeen = now
    changed = true
  }
  if (!host && away && h && !r.pause) {
    pause(r, "Host disconnected")
    return true
  }
  if (host && r.pause === "Host disconnected") {
    resume(r)
    return true
  }
  if (r.pause) return changed
  if (host && away && h) {
    if (h.until) h.until = now + r.next.timer * 1000
    if (r.auto) r.auto = now + 5000
    return true
  }
  if (h?.until && h.phase === "play" && now >= h.until) {
    pause(r, "Turn expired")
    return true
  }
  if (r.auto && now >= r.auto) {
    r.auto = 0
    if (funded(r).length >= 2) deal(r)
    return true
  }
  return changed
}

function voidHand(r: Room) {
  const h = r.hand!
  check(h && h.phase !== "done")
  for (const s of h.seats) get(r, s).stack += s.paid
  log(r, "Hand #" + h.num + " voided by host · all bets refunded.")
  r.pause = ""
  r.auto = 0
  r.button = h.lastButton
  r.progress = h.rotationBefore
  finishPending(r)
  r.hand = null
}

export function change(r: Room, b: Command) {
  command(r, b)
  if (r.hand?.phase === "done" && !r.pause && !r.closed) {
    if (funded(r).length < 2) r.auto = 0
    else if (!r.auto) r.auto = Date.now() + 5000
  }
}

function command(r: Room, b: Command) {
  const h = r.hand,
    live = h && h.phase !== "done"
  if (b.type === "join") {
    if (r.players.some((p) => p.key === b.key)) {
      member(r, b.key)
      return
    }
    const open = available(r)
    check(open.length, "This table is full.")
    const p = player(b.key, b.name)
    p.position = b.position ?? open[0]
    p.avatar = amount(b.avatar ?? 0, 0, 8)
    check(open.includes(p.position), "That seat is taken. Pick another.")
    check(
      !people(r).some((x) => x.name.toLowerCase() === p.name.toLowerCase()),
      "That name is already seated.",
    )
    r.players.push(p)
    log(r, p.name + " joined.")
    return
  }
  const p = member(r, b.key)
  const seat = h?.seats.find((s) => s.id === p.id)
  if (b.type === "avatar") {
    p.avatar = amount(b.avatar, 0, 8)
    return
  }
  if (b.type === "chat") {
    check(
      typeof b.text === "string" && b.text.trim().length > 0 && b.text.length <= 240,
      "Keep messages under 240 characters.",
    )
    r.chat.push({ name: p.name, text: b.text.trim(), at: Date.now() })
    if (r.chat.length > 100) r.chat.shift()
    return
  }
  if (b.type === "rabbit") {
    check(
      r.next.rabbit && h?.phase === "done" && h.street < 3 && b.num === h.num,
      "Rabbit hunt requires a hand that ended before the river.",
    )
    rabbitHunt(r)
    return
  }
  if (b.type === "act") {
    check(!r.pause, "The table is paused.")
    check(
      h && h.phase === "play" && h.seats[h.actor] === seat && b.num === h.num && b.seq === h.seq,
      "The turn has changed.",
    )
    action(r, b.kind, b.target)
    return
  }
  if (b.type === "show" || b.type === "hide") {
    check(h && seat && b.num === h.num, "These cards aren’t in play.")
    amount(b.index, -1, seat.cards.length - 1)
    const visible = b.type === "show"
    check(visible || !seat.locked, "Required reveals stay visible.")
    if (b.index === -1) seat.shown.fill(visible)
    else seat.shown[b.index] = visible
    log(
      r,
      p.name + (visible ? " showed " : " hid ") + (b.index === -1 ? "their cards." : "a card."),
    )
    return
  }
  if (b.type === "sit") {
    p.sit = !p.sit
    log(r, p.name + (p.sit ? " will sit out." : " is back."))
    return
  }
  const host = p === r.players[0]
  check(host || b.type === "leave", "Only the host can do that.")
  if (b.type === "kick" || b.type === "leave") {
    const target = b.type === "leave" ? p : people(r).find((x) => x.id === b.id)
    check(target && target !== r.players[0], "The host must end the table or transfer hosting.")
    if (b.type === "kick" && live && b.kind !== "now" && h.seats.some((s) => s.id === target.id)) {
      target.kicking = !target.kicking
      log(r, target.name + (target.kicking ? " will be removed after the hand." : " will stay."))
      return
    }
    target.gone = true
    log(r, target.name + (b.type === "leave" ? " left." : " was removed by the host."))
    if (h && h.actor >= 0 && h.seats[h.actor].id === target.id) {
      if (r.pause === "Turn expired") r.pause = ""
      action(r, legal(r).call ? "fold" : "check", 0)
    }
    return
  }
  if (b.type === "stacks") {
    check(b.stacks && typeof b.stacks === "object")
    for (const [id, n] of Object.entries(b.stacks)) {
      const q = people(r).find((x) => x.id === id)
      check(q, "Player left the table.")
      amount(n, 0)
      if (live && h.seats.some((s) => s.id === id)) {
        q.queued = n
        log(r, "Host queued " + money(n) + " for " + q.name + " after this hand.")
        continue
      }
      if (q.stack !== n)
        record(r, "Host set " + q.name + " · " + money(q.stack) + " to " + money(n))
      q.stack = n
    }
    return
  }
  if (b.type === "appearance") {
    const felt = amount(b.felt!, 0, felts.length - 1)
    const deckStyle = amount(b.deckStyle!, 0, decks.length - 1)
    r.felt = felt
    r.deckStyle = deckStyle
    return
  }
  if (b.type === "config") {
    const opts = config(b.config)
    if (
      opts.orbit !== r.next.orbit ||
      opts.game !== r.next.game ||
      opts.every !== r.next.every ||
      String(opts.mix) !== String(r.next.mix)
    )
      r.progress = 0
    if (!opts.stand && !live) {
      r.entrants = []
      r.standing = []
    }
    if (h && h.phase === "play" && !r.pause && r.next.timer !== opts.timer)
      h.until = opts.timer ? Date.now() + opts.timer * 1000 : 0
    r.next = opts
    rabbitHunt(r)
    log(r, "Table updated · " + opts.game + " · " + money(opts.sb) + " / " + money(opts.bb))
    return
  }
  if (b.type === "pause") {
    if (r.pause) resume(r)
    else pause(r, "Paused by host")
    return
  }
  if (b.type === "timeout") {
    check(h && r.pause === "Turn expired" && h.seq === b.seq && h.num === b.num)
    r.pause = ""
    action(r, legal(r).call ? "fold" : "check", 0)
    return
  }
  if (b.type === "deal") {
    check(!r.pause, "Resume the table first.")
    check(b.num === r.num, "The table has changed.")
    deal(r)
    return
  }
  if (b.type === "close") {
    if (live) voidHand(r)
    r.closed = true
    return
  }
  check(h && b.num === h.num, "The hand has changed.")
  if (b.type === "void") {
    voidHand(r)
    return
  }
  if (b.type === "run") {
    check(!r.pause)
    run(r, b.target, b.choices)
    return
  }
  throw new Invalid("Unknown command.")
}
