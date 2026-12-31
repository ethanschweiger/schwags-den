import { drawValue } from "./draw.ts"
import { best } from "../cards.ts"
import { money, drawGame } from "../shared.ts"
import { type Hand, type Seat, check, type Room, log, get, finishPending, funded } from "./model.ts"
import { sideGames } from "./side-games.ts"

export function pots(hand: Hand) {
  const levels = [...new Set(hand.seats.map((seat) => seat.paid))]
    .filter((paid) => paid > 0)
    .sort((left, right) => left - right)
  const order = [...hand.seats.slice(1), hand.seats[0]]
  const parts: { total: number; eligible: Seat[]; refund: boolean }[] = []
  let last = 0
  for (const level of levels) {
    const payers = hand.seats.filter((seat) => seat.paid >= level)
    const total = (level - last) * payers.length
    last = level
    const refund = payers.length === 1
    const eligible = refund ? payers : order.filter((seat) => !seat.fold && seat.paid >= level)
    check(eligible.length, "No eligible winner.")
    const prev = parts[parts.length - 1]
    if (
      prev &&
      !refund &&
      prev.eligible.length === eligible.length &&
      prev.eligible.every((seat, i) => seat === eligible[i])
    )
      prev.total += total
    else parts.push({ total, eligible, refund })
  }
  return parts
}

function showdown(hand: Hand, parts: ReturnType<typeof pots>, scores: Map<Seat, number>[]) {
  const start = hand.aggressor ? hand.seats.findIndex((seat) => seat.id === hand.aggressor) : 1
  const order = [...hand.seats.slice(start), ...hand.seats.slice(0, start)]
  const reveal = (seat: Seat) => {
    if (!hand.order.includes(seat.id)) hand.order.push(seat.id)
    seat.locked = true
    seat.shown.fill(true)
  }
  const base = hand.bomb && hand.options.double ? 2 : 1
  // Settle the last side pot first. A later hand may muck once it is beaten on every relevant board.
  for (let idx = parts.length - 1; idx >= 0; idx--) {
    const part = parts[idx]
    if (part.refund || part.eligible.length < 2) continue
    const shown = part.eligible.filter((seat) => seat.shown.every(Boolean))
    for (const seat of order) {
      if (!part.eligible.includes(seat) || shown.includes(seat)) continue
      if (
        scores
          .slice(0, base * (hand.choices[idx] || 1))
          .some((board) => shown.every((opponent) => board.get(opponent)! <= board.get(seat)!))
      ) {
        reveal(seat)
        shown.push(seat)
      }
    }
  }
  if (hand.seats.filter((seat) => !seat.fold).length > 1)
    for (const seat of order)
      if (seat.prize) {
        if (!seat.shown.every(Boolean)) reveal(seat)
        seat.locked = true
      }
}

export function rabbitHunt(room: Room) {
  const hand = room.hand
  if (
    !hand ||
    drawGame(hand.options.game) ||
    !room.next.rabbit ||
    hand.phase !== "done" ||
    hand.street >= 3 ||
    hand.rabbit
  )
    return
  const start = hand.boards[0].length
  const count = hand.boards.length
  if (hand.deck.length < (5 - start) * count) return
  const boards = hand.boards.map((board) => board.slice())
  let cursor = 0
  while (boards[0].length < 5) {
    for (const board of boards) {
      const drawCount = board.length === 0 ? 3 : 1
      board.push(...hand.deck.slice(cursor, cursor + drawCount))
      cursor += drawCount
    }
  }
  hand.boards = boards
  hand.rabbit = true
  const line =
    "Rabbit hunt · " +
    boards
      .map(
        (board, i) =>
          (count > 1 ? "Board " + (i + 1) + " · " : "") +
          board
            .slice(start)
            .map((card) => "23456789TJQKA"[card % 13] + "♠♥♦♣"[Math.floor(card / 13)])
            .join(" "),
      )
      .join(" / ")
  if (room.history.length) room.history[0] += "\n" + line
  log(room, line)
}

export function settle(room: Room) {
  const hand = room.hand!
  const live = hand.seats.filter((seat) => !seat.fold)
  const isDraw = drawGame(hand.options.game)
  const scores = isDraw
    ? [new Map(live.map((seat) => [seat, drawValue(hand.options.game, seat.cards).score]))]
    : hand.boards.map(
        (board) =>
          new Map(live.map((seat) => [seat, live.length > 1 ? best(seat.cards, board) : 0])),
      )
  const parts = pots(hand)
  for (const [idx, { total, eligible, refund }] of parts.entries()) {
    if (refund) {
      eligible[0].refund += total
      continue
    }
    const boardCount =
      eligible.length === 1
        ? 1
        : (hand.choices[idx] || 1) * (hand.bomb && hand.options.double ? 2 : 1)
    for (let boardIndex = 0; boardIndex < boardCount; boardIndex++) {
      const winScore = Math.max(...eligible.map((seat) => scores[boardIndex].get(seat)!))
      const winners = eligible.filter((seat) => scores[boardIndex].get(seat) === winScore)
      const share = Math.floor(total / boardCount) + (boardIndex < total % boardCount ? 1 : 0)
      const parts: string[] = []
      winners.forEach((seat, winnerIndex) => {
        const award =
          Math.floor(share / winners.length) + (winnerIndex < share % winners.length ? 1 : 0)
        if (!award) return
        seat.prize += award
        parts.push(get(room, seat).name + " +" + money(award))
      })
      if (parts.length)
        hand.summary.push(
          (idx ? "Side " + idx : "Main") +
            (boardCount > 1 ? " · Board " + (boardIndex + 1) : "") +
            " · " +
            parts.join(", "),
        )
    }
  }
  showdown(hand, parts, scores)
  if (isDraw) {
    for (const seat of live) {
      if (seat.shown.every(Boolean) && seat.prize)
        hand.summary.push(
          get(room, seat).name + " · " + drawValue(hand.options.game, seat.cards).description,
        )
    }
  }
  for (const seat of hand.seats) {
    const player = get(room, seat)
    player.stack += seat.prize + seat.refund
    player.net += seat.prize + seat.refund - seat.paid
    player.hands++
    if (seat.prize) player.won++
    if (!hand.bomb) {
      player.normal++
      if (seat.voluntary) player.vol++
    }
    if (seat.refund) log(room, player.name + " · " + money(seat.refund) + " returned")
  }
  // Bounties use the post-pot balances before queued stack edits take effect.
  sideGames(room, hand)
  check(
    hand.seats.reduce((sum, seat) => sum + get(room, seat).stack, 0) === hand.before,
    "Chip totals disagree.",
  )
  room.completed++
  hand.phase = "done"
  hand.actor = -1
  hand.until = 0
  room.pause = ""
  for (const id of hand.order)
    log(room, room.players.find((player) => player.id === id)!.name + " showed at showdown.")
  for (const item of hand.summary) log(room, item)
  const face = (cards: number[]) =>
    cards.map((card) => "23456789TJQKA"[card % 13] + "♠♥♦♣"[Math.floor(card / 13)]).join(" ")
  room.history.unshift(
    "#" +
      hand.num +
      " · " +
      hand.options.game +
      " · " +
      (isDraw ? hand.street + " draws" : hand.boards.map(face).join(" / ")) +
      "\n" +
      hand.seats
        .map(
          (seat) =>
            get(room, seat).name +
            " " +
            (seat.shown.every(Boolean) ? face(seat.cards) : seat.fold ? "folded" : "mucked") +
            " · " +
            money(seat.paid - seat.refund) +
            " in",
        )
        .join("\n") +
      "\n" +
      hand.summary.join("\n"),
  )
  room.history.length = Math.min(100, room.history.length)
  rabbitHunt(room)
  finishPending(room)
  room.auto = funded(room).length >= 2 ? Date.now() + 5000 : 0
}
