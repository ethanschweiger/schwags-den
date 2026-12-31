import { money, games } from "../shared.ts"
import { type Room, type Hand, type Player, record, get, log } from "./model.ts"

export function sideGames(room: Room, hand: Hand) {
  const winners = hand.seats.filter((seat) => seat.prize)
  const opts = hand.options
  const pay = (payer: Player, recipient: Player, amount: number, which: string) => {
    amount = Math.min(amount, payer.stack)
    if (amount > 0) {
      payer.stack -= amount
      recipient.stack += amount
      payer.net -= amount
      recipient.net += amount
      record(room, which + " · " + payer.name + " paid " + recipient.name + " " + money(amount))
    }
  }
  if (opts.seven && opts.game === games[0] && winners.length === 1) {
    const winner = winners[0],
      [firstCard, secondCard] = winner.cards
    if (
      Math.floor(firstCard / 13) !== Math.floor(secondCard / 13) &&
      Math.min(firstCard % 13, secondCard % 13) === 0 &&
      Math.max(firstCard % 13, secondCard % 13) === 5
    ) {
      winner.locked = true
      winner.shown.fill(true)
      for (const otherSeat of hand.seats)
        if (otherSeat !== winner) pay(get(room, otherSeat), get(room, winner), opts.seven, "7–2")
    }
  }
  if (opts.stand) {
    if (
      !room.entrants.length ||
      room.entrants.some((id) => !hand.seats.some((otherSeat) => otherSeat.id === id))
    ) {
      room.entrants = hand.seats.map((seat) => seat.id)
      room.standing = [...room.entrants]
    }
    if (winners.length === 1 && room.standing.includes(winners[0].id)) {
      room.standing = room.standing.filter((id) => id !== winners[0].id)
      log(room, get(room, winners[0]).name + " sat down in Stand Up.")
    }
    if (room.standing.length === 1) {
      const loser = room.players.find((player) => room.standing[0] === player.id)!
      const others = room.entrants.filter((entrantId) => entrantId !== loser.id)
      // Cap everyone equally so seat order cannot favor one creditor.
      const per = Math.min(opts.stand, Math.floor(loser.stack / others.length))
      for (const id of others)
        pay(
          loser,
          room.players.find((player) => player.id === id)!,
          per,
          "Stand Up",
        )
      room.entrants = []
      room.standing = []
    }
  }
  if (!room.next.stand) {
    room.standing = []
    room.entrants = []
  }
}
