import { money, games } from "../shared.ts"
import { type Room, type Hand, type Player, record, get, log } from "./model.ts"

export function sideGames(r: Room, h: Hand) {
  const winners = h.seats.filter((s) => s.prize)
  const opts = h.options
  const pay = (a: Player, b: Player, n: number, which: string) => {
    n = Math.min(n, a.stack)
    if (n > 0) {
      a.stack -= n
      b.stack += n
      a.net -= n
      b.net += n
      record(r, which + " · " + a.name + " paid " + b.name + " " + money(n))
    }
  }
  if (opts.seven && opts.game === games[0] && winners.length === 1) {
    const s = winners[0],
      [a, b] = s.cards
    if (
      Math.floor(a / 13) !== Math.floor(b / 13) &&
      Math.min(a % 13, b % 13) === 0 &&
      Math.max(a % 13, b % 13) === 5
    ) {
      s.locked = true
      s.shown.fill(true)
      for (const q of h.seats) if (q !== s) pay(get(r, q), get(r, s), opts.seven, "7–2")
    }
  }
  if (opts.stand) {
    if (!r.entrants.length || r.entrants.some((id) => !h.seats.some((q) => q.id === id))) {
      r.entrants = h.seats.map((s) => s.id)
      r.standing = [...r.entrants]
    }
    if (winners.length === 1 && r.standing.includes(winners[0].id)) {
      r.standing = r.standing.filter((id) => id !== winners[0].id)
      log(r, get(r, winners[0]).name + " sat down in Stand Up.")
    }
    if (r.standing.length === 1) {
      const loser = r.players.find((p) => r.standing[0] === p.id)!
      const others = r.entrants.filter((x) => x !== loser.id)
      const per = Math.min(opts.stand, Math.floor(loser.stack / others.length))
      for (const id of others)
        pay(
          loser,
          r.players.find((p) => p.id === id)!,
          per,
          "Stand Up",
        )
      r.entrants = []
      r.standing = []
    }
  }
  if (!r.next.stand) {
    r.standing = []
    r.entrants = []
  }
}
