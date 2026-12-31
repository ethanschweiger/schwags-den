import { describe } from "../cards.ts"
import { legal } from "./betting.ts"
import { type Room, member, check, type Player, pot, available, funded } from "./model.ts"
import { pots } from "./settlement.ts"

export function view(r: Room, key: string, rev: number) {
  return tableView(r, member(r, key), rev)
}

export function watch(r: Room, rev: number, knownRev?: number) {
  check(!r.closed, "This table has closed.")
  if (knownRev === rev) return { same: true, now: Date.now() }
  return tableView(r, null, rev)
}

function tableView(r: Room, p: Player | null, rev: number) {
  const h = r.hand
  const hand = h && {
    portions: pots(h)
      .filter((t) => !t.refund)
      .map((t) => ({ amount: t.total, ids: t.eligible.map((s) => s.id) })),
    choices: h.choices,
    order: h.order,
    runStart: h.runStart,
    rabbit: h.rabbit,
    sound: h.sound,
    num: h.num,
    opts: h.options,
    phase: h.phase,
    runs: h.runs,
    bomb: h.bomb,
    boards: h.boards,
    street: h.street,
    actor: h.seats[h.actor]?.id ?? "",
    until: h.until,
    seq: h.seq,
    pot: pot(h) - h.seats.reduce((a, s) => a + s.refund, 0),
    summary: h.summary,
    legal: p && !r.pause && h.seats[h.actor]?.id === p.id ? legal(r) : null,
    seats: h.seats.map((s) => ({
      id: s.id,
      bet: s.bet,
      paid: s.paid,
      fold: s.fold,
      label: s.label,
      prize: s.prize,
      shown: s.shown,
      locked: !!s.locked,
      cards: s.cards.map((c, i) => (s.id === p?.id || s.shown[i] ? c : -1)),
      descriptions:
        s.id === p?.id
          ? h.boards.map((board) =>
              describe(s.cards, h.rabbit ? board.slice(0, [0, 3, 4, 5][h.street]) : board),
            )
          : [],
    })),
  }
  const host = p === r.players[0]
  return {
    rev,
    felt: r.felt ?? 0,
    deckStyle: r.deckStyle ?? 0,
    auto: r.auto,
    pause: r.pause,
    standing: r.standing,
    chat: p ? r.chat : [],
    history: p ? r.history : [],
    ledger: p ? r.ledger : [],
    log: p ? r.log : [],
    code: r.code,
    next: r.next,
    button: r.button,
    hand,
    num: r.num,
    completed: r.completed,
    host: r.players[0].id,
    me: p?.id ?? "",
    spectator: p === null,
    openPositions: available(r),
    now: Date.now(),
    funded: funded(r).length,
    netLedger: p ? r.players.map(({ id, name, net, gone }) => ({ id, name, net, gone })) : [],
    players: r.players
      .filter((q) => host || !q.gone || h?.seats.some((s) => s.id === q.id))
      .map((q) => {
        const { id, name, stack, sit, gone, position, avatar, hands, won, net, vol, normal } = q
        return {
          id,
          name,
          stack,
          sit,
          gone,
          position,
          avatar,
          queued: p ? q.queued : null,
          kicking: p ? q.kicking : false,
          stats: host || p === q ? { hands, won, net, vol, normal } : null,
        }
      }),
  }
}

export type State = ReturnType<typeof view> & { idleUntil?: number }
