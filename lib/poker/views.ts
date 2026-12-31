import { drawValue } from "./draw.ts"
import { drawGame } from "../shared.ts"
import { describe } from "../cards.ts"
import { legal } from "./betting.ts"
import {
  type Room,
  type Hand,
  member,
  check,
  type Player,
  pot,
  available,
  funded,
} from "./model.ts"
import { pots } from "./settlement.ts"

export function view(room: Room, key: string, rev: number) {
  return tableView(room, member(room, key), rev)
}

export function watch(room: Room, rev: number, knownRev?: number) {
  check(!room.closed, "This table has closed.")
  if (knownRev === rev) return { same: true, now: Date.now() }
  return tableView(room, null, rev)
}

// Only the waiting player needs a price. The biggest visible bet can be
// below the price to call when a blind was short.
function waitingTurn(hand: Hand, viewer: Player | null) {
  if (!viewer || viewer.gone) return null
  const index = hand.seats.findIndex((seat) => seat.id === viewer.id)
  if (index < 0 || index === hand.actor || hand.seats[index].fold) return null
  if (hand.phase === "draw") {
    // Draws go once around the table, ending with the button at index zero.
    const position = (seat: number) => seat || hand.seats.length
    return position(index) > position(hand.actor) ? { type: "draw" as const } : null
  }
  if (hand.phase !== "play" || !viewer.stack) return null
  const seat = hand.seats[index]
  const due = Math.max(0, hand.high - seat.bet)
  if (!due && seat.last >= 0) return null
  return { type: "play" as const, high: hand.high, call: Math.min(viewer.stack, due) }
}

function tableView(room: Room, viewer: Player | null, rev: number) {
  // A host can manage stacks but has no special access to hole cards.
  // Build an allowlist here so new stored fields stay private by default.
  const currentHand = room.hand
  const hand = currentHand && {
    portions: pots(currentHand)
      .filter((portion) => !portion.refund)
      .map((portion) => ({ amount: portion.total, ids: portion.eligible.map((seat) => seat.id) })),
    choices: currentHand.choices,
    order: currentHand.order,
    runStart: currentHand.runStart,
    rabbit: currentHand.rabbit,
    sound: currentHand.sound,
    num: currentHand.num,
    opts: currentHand.options,
    phase: currentHand.phase,
    runs: currentHand.runs,
    bomb: currentHand.bomb,
    boards: currentHand.boards,
    street: currentHand.street,
    actor: currentHand.seats[currentHand.actor]?.id ?? "",
    until: currentHand.until,
    seq: currentHand.seq,
    pot: pot(currentHand) - currentHand.seats.reduce((sum, seat) => sum + seat.refund, 0),
    summary: currentHand.summary,
    waiting: room.pause ? null : waitingTurn(currentHand, viewer),
    legal:
      viewer &&
      currentHand.phase === "play" &&
      !room.pause &&
      currentHand.seats[currentHand.actor]?.id === viewer.id
        ? legal(room)
        : null,
    seats: currentHand.seats.map((seat) => ({
      id: seat.id,
      bet: seat.bet,
      paid: seat.paid,
      fold: seat.fold,
      label: seat.label,
      prize: seat.prize,
      shown: seat.shown,
      locked: !!seat.locked,
      cards: seat.cards.map((card, i) => (seat.id === viewer?.id || seat.shown[i] ? card : -1)),
      descriptions:
        seat.id === viewer?.id
          ? drawGame(currentHand.options.game)
            ? [drawValue(currentHand.options.game, seat.cards).description]
            : currentHand.boards.map((board) =>
                describe(
                  seat.cards,
                  currentHand.rabbit ? board.slice(0, [0, 3, 4, 5][currentHand.street]) : board,
                ),
              )
          : [],
    })),
  }
  const host = viewer === room.players[0]
  return {
    rev,
    felt: room.felt ?? 0,
    deckStyle: room.deckStyle ?? 0,
    auto: room.auto,
    pause: room.pause,
    standing: room.standing,
    chat: viewer ? room.chat : [],
    history: viewer ? room.history : [],
    ledger: viewer ? room.ledger : [],
    log: viewer ? room.log : [],
    code: room.code,
    next: room.next,
    button: room.button,
    hand,
    num: room.num,
    completed: room.completed,
    progress: room.progress,
    orbitSize: room.orbitSize,
    host: room.players[0].id,
    me: viewer?.id ?? "",
    spectator: viewer === null,
    openPositions: available(room),
    now: Date.now(),
    funded: funded(room).length,
    netLedger: viewer
      ? room.players.map(({ id, name, net, gone }) => ({ id, name, net, gone }))
      : [],
    players: room.players
      .filter(
        (player) =>
          host || !player.gone || currentHand?.seats.some((seat) => seat.id === player.id),
      )
      .map((player) => {
        const { id, name, stack, sit, gone, position, avatar, hands, won, net, vol, normal } =
          player
        return {
          id,
          name,
          stack,
          sit,
          gone,
          position,
          avatar,
          queued: viewer ? player.queued : null,
          kicking: viewer ? player.kicking : false,
          stats: host || viewer === player ? { hands, won, net, vol, normal } : null,
        }
      }),
  }
}

export type State = ReturnType<typeof view> & { idleUntil?: number }
