// Reject the incomplete range so every outcome has the same number of 32-bit inputs.
export function randomIndex(size: number) {
  const u = new Uint32Array(1)
  const limit = 2 ** 32 - (2 ** 32 % size)
  do {
    crypto.getRandomValues(u)
  } while (u[0] >= limit)
  return u[0] % size
}
export function shuffle() {
  const cards = Array.from({ length: 52 }, (_, i) => i)
  for (let i = 51; i > 0; i--) {
    const j = randomIndex(i + 1)
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  return cards
}
// Category followed by five base-15 digits in tie-break order.
export const unit = 15 ** 5
export function score(hand: number[]) {
  const r = hand.map((c) => (c % 13) + 2).sort((a, b) => b - a)
  const flush = hand.every((c) => Math.floor(c / 13) === Math.floor(hand[0] / 13))
  const freq = Array(15).fill(0)
  for (const v of r) freq[v]++
  const distinct = r.filter((v, i) => i === 0 || r[i - 1] !== v)
  const high =
    distinct.length === 5 ? (r[0] - r[4] === 4 ? r[0] : r[0] === 14 && r[1] === 5 ? 5 : 0) : 0
  if (high) return (flush ? 8 : 4) * unit + high
  distinct.sort((a, b) => freq[b] - freq[a] || b - a)
  const [x, y] = distinct
  const type =
    freq[x] === 4
      ? 7
      : freq[x] === 3 && freq[y] === 2
        ? 6
        : flush
          ? 5
          : freq[x] === 3
            ? 3
            : freq[x] === 2
              ? freq[y] === 2
                ? 2
                : 1
              : 0
  let total = type
  for (let i = 0; i < 5; i++) total = total * 15 + (distinct[i] || 0)
  return total
}
function choose(cards: number[], n: number): number[][] {
  if (!n) return [[]]
  const out: number[][] = []
  for (let i = 0; i <= cards.length - n; i++)
    for (const rest of choose(cards.slice(i + 1), n - 1)) out.push([cards[i], ...rest])
  return out
}
export function best(hole: number[], board: number[]) {
  if (hole.length === 2) return Math.max(...choose([...hole, ...board], 5).map(score))
  let top = 0
  const triples = choose(board, 3)
  for (const pair of choose(hole, 2))
    for (const triple of triples) top = Math.max(top, score([...pair, ...triple]))
  return top
}

const single = [
  "",
  "",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Jack",
  "Queen",
  "King",
  "Ace",
]
const multiple = single.map((r, i) => (i === 6 ? "Sixes" : r + "s"))
export function describe(hole: number[], board: number[]) {
  if (!board.length) {
    const ranks = hole.map((c) => (c % 13) + 2).sort((a, b) => b - a)
    const pair = ranks.find((x, i) => x === ranks[i + 1])
    return (
      (pair ? "Pair of " + multiple[pair] : single[ranks[0]] + " high") +
      (hole.length > 2 ? " · starting cards" : "")
    )
  }
  const total = best(hole, board),
    type = Math.floor(total / unit)
  const a = Math.floor(total / 15 ** 4) % 15,
    b = Math.floor(total / 15 ** 3) % 15,
    high = total % 15
  switch (type) {
    case 8:
      return high === 14 ? "Royal flush" : "Straight flush · " + single[high] + " high"
    case 7:
      return "Four of a kind · " + multiple[a]
    case 6:
      return "Full house · " + multiple[a] + " over " + multiple[b]
    case 5:
      return "Flush · " + single[a] + " high"
    case 4:
      return "Straight · " + single[high] + " high"
    case 3:
      return "Three of a kind · " + multiple[a]
    case 2:
      return "Two pair · " + multiple[a] + " and " + multiple[b]
    case 1:
      return "Pair of " + multiple[a]
    default:
      return single[a] + " high"
  }
}
