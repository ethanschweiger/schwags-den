import { best } from "../cards.ts"
import { money } from "../shared.ts"
import { type Hand, type Seat, check, type Room, log, get, finishPending, funded } from "./model.ts"
import { sideGames } from "./side-games.ts"

export function pots(h: Hand) {
  const levels = [...new Set(h.seats.map((s) => s.paid))].filter((v) => v > 0).sort((a, b) => a - b)
  const order = [...h.seats.slice(1), h.seats[0]]
  const parts: { total: number; eligible: Seat[]; refund: boolean }[] = []
  let last = 0
  for (const level of levels) {
    const payers = h.seats.filter((s) => s.paid >= level)
    const total = (level - last) * payers.length
    last = level
    const refund = payers.length === 1
    const eligible = refund ? payers : order.filter((s) => !s.fold && s.paid >= level)
    check(eligible.length, "No eligible winner.")
    const prev = parts[parts.length - 1]
    if (
      prev &&
      !refund &&
      prev.eligible.length === eligible.length &&
      prev.eligible.every((s, i) => s === eligible[i])
    )
      prev.total += total
    else parts.push({ total, eligible, refund })
  }
  return parts
}

function showdown(h: Hand, parts: ReturnType<typeof pots>, scores: Map<Seat, number>[]) {
  const start = h.aggressor ? h.seats.findIndex((s) => s.id === h.aggressor) : 1
  const order = [...h.seats.slice(start), ...h.seats.slice(0, start)]
  const reveal = (s: Seat) => {
    if (!h.order.includes(s.id)) h.order.push(s.id)
    s.locked = true
    s.shown.fill(true)
  }
  const base = h.bomb && h.options.double ? 2 : 1
  // Settle the last side pot first. A later hand may muck once it is beaten on every relevant board.
  for (let idx = parts.length - 1; idx >= 0; idx--) {
    const part = parts[idx]
    if (part.refund || part.eligible.length < 2) continue
    const shown = part.eligible.filter((s) => s.shown.every(Boolean))
    for (const s of order) {
      if (!part.eligible.includes(s) || shown.includes(s)) continue
      if (
        scores
          .slice(0, base * (h.choices[idx] || 1))
          .some((board) => shown.every((o) => board.get(o)! <= board.get(s)!))
      ) {
        reveal(s)
        shown.push(s)
      }
    }
  }
  if (h.seats.filter((s) => !s.fold).length > 1)
    for (const s of order)
      if (s.prize) {
        if (!s.shown.every(Boolean)) reveal(s)
        s.locked = true
      }
}

export function rabbitHunt(r: Room) {
  const h = r.hand
  if (!h || !r.next.rabbit || h.phase !== "done" || h.street >= 3 || h.rabbit) return
  const start = h.boards[0].length
  const count = h.boards.length
  if (h.deck.length < (5 - start) * count) return
  const boards = h.boards.map((b) => b.slice())
  let cursor = 0
  while (boards[0].length < 5) {
    for (const board of boards) {
      const n = board.length === 0 ? 3 : 1
      board.push(...h.deck.slice(cursor, cursor + n))
      cursor += n
    }
  }
  h.boards = boards
  h.rabbit = true
  const line =
    "Rabbit hunt · " +
    boards
      .map(
        (b, i) =>
          (count > 1 ? "Board " + (i + 1) + " · " : "") +
          b
            .slice(start)
            .map((c) => "23456789TJQKA"[c % 13] + "♠♥♦♣"[Math.floor(c / 13)])
            .join(" "),
      )
      .join(" / ")
  if (r.history.length) r.history[0] += "\n" + line
  log(r, line)
}

export function settle(r: Room) {
  const h = r.hand!
  const live = h.seats.filter((s) => !s.fold)
  const scores = h.boards.map(
    (b) => new Map(live.map((s) => [s, live.length > 1 ? best(s.cards, b) : 0])),
  )
  const parts = pots(h)
  for (const [idx, { total, eligible, refund }] of parts.entries()) {
    if (refund) {
      eligible[0].refund += total
      continue
    }
    const n =
      eligible.length === 1 ? 1 : (h.choices[idx] || 1) * (h.bomb && h.options.double ? 2 : 1)
    for (let i = 0; i < n; i++) {
      const winScore = Math.max(...eligible.map((s) => scores[i].get(s)!))
      const winners = eligible.filter((s) => scores[i].get(s) === winScore)
      const share = Math.floor(total / n) + (i < total % n ? 1 : 0)
      const parts: string[] = []
      winners.forEach((s, j) => {
        const award = Math.floor(share / winners.length) + (j < share % winners.length ? 1 : 0)
        if (!award) return
        s.prize += award
        parts.push(get(r, s).name + " +" + money(award))
      })
      if (parts.length)
        h.summary.push(
          (idx ? "Side " + idx : "Main") +
            (n > 1 ? " · Board " + (i + 1) : "") +
            " · " +
            parts.join(", "),
        )
    }
  }
  showdown(h, parts, scores)
  for (const s of h.seats) {
    const p = get(r, s)
    p.stack += s.prize + s.refund
    p.net += s.prize + s.refund - s.paid
    p.hands++
    if (s.prize) p.won++
    if (!h.bomb) {
      p.normal++
      if (s.voluntary) p.vol++
    }
    if (s.refund) log(r, p.name + " · " + money(s.refund) + " returned")
  }
  sideGames(r, h)
  check(h.seats.reduce((n, s) => n + get(r, s).stack, 0) === h.before, "Chip totals disagree.")
  r.completed++
  h.phase = "done"
  h.actor = -1
  h.until = 0
  r.pause = ""
  for (const id of h.order)
    log(r, r.players.find((p) => p.id === id)!.name + " showed at showdown.")
  for (const item of h.summary) log(r, item)
  const face = (cards: number[]) =>
    cards.map((c) => "23456789TJQKA"[c % 13] + "♠♥♦♣"[Math.floor(c / 13)]).join(" ")
  r.history.unshift(
    "#" +
      h.num +
      " · " +
      h.options.game +
      " · " +
      h.boards.map(face).join(" / ") +
      "\n" +
      h.seats
        .map(
          (s) =>
            get(r, s).name +
            " " +
            (s.shown.every(Boolean) ? face(s.cards) : s.fold ? "folded" : "mucked") +
            " · " +
            money(s.paid - s.refund) +
            " in",
        )
        .join("\n") +
      "\n" +
      h.summary.join("\n"),
  )
  r.history.length = Math.min(100, r.history.length)
  rabbitHunt(r)
  finishPending(r)
  r.auto = funded(r).length >= 2 ? Date.now() + 5000 : 0
}
