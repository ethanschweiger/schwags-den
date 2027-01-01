// Reject the incomplete range so every outcome has the same number of 32-bit inputs.
export function randomIndex(size: number) {
  const sample = new Uint32Array(1)
  const limit = 2 ** 32 - (2 ** 32 % size)
  do {
    crypto.getRandomValues(sample)
  } while (sample[0] >= limit)
  return sample[0] % size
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
  return scoreFive(hand, true)
}

// A-2-3-4-5 is ace high in deuce-to-seven. All other categories and
// kickers use the same ordering as high poker, with the lowest score winning.
export function deuceToSeven(hand: number[]) {
  const total = scoreFive(hand, false)
  const ranks = hand
    .map((card) => card % 13)
    .sort((a, b) => b - a)
    .map((rank) => "23456789TJQKA"[rank])
    .join("-")
  return { score: -total, description: total < unit ? "Low · " + ranks : describeScore(total) }
}

function scoreFive(hand: number[], wheel: boolean) {
  const ranks = hand.map((card) => (card % 13) + 2).sort((a, b) => b - a)
  const flush = hand.every((card) => Math.floor(card / 13) === Math.floor(hand[0] / 13))
  const freq = Array(15).fill(0)
  for (const rank of ranks) freq[rank]++
  const distinct = ranks.filter((rank, i) => i === 0 || ranks[i - 1] !== rank)
  const high =
    distinct.length === 5
      ? ranks[0] - ranks[4] === 4
        ? ranks[0]
        : wheel && ranks[0] === 14 && ranks[1] === 5
          ? 5
          : 0
      : 0
  if (high) return (flush ? 8 : 4) * unit + high
  distinct.sort((a, b) => freq[b] - freq[a] || b - a)
  const [primaryRank, secondaryRank] = distinct
  const type =
    freq[primaryRank] === 4
      ? 7
      : freq[primaryRank] === 3 && freq[secondaryRank] === 2
        ? 6
        : flush
          ? 5
          : freq[primaryRank] === 3
            ? 3
            : freq[primaryRank] === 2
              ? freq[secondaryRank] === 2
                ? 2
                : 1
              : 0
  let total = type
  for (let i = 0; i < 5; i++) total = total * 15 + (distinct[i] || 0)
  return total
}
function choose(cards: number[], count: number): number[][] {
  if (!count) return [[]]
  const out: number[][] = []
  for (let i = 0; i <= cards.length - count; i++)
    for (const rest of choose(cards.slice(i + 1), count - 1)) out.push([cards[i], ...rest])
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
const multiple = single.map((label, i) => (i === 6 ? "Sixes" : label + "s"))
export function describe(hole: number[], board: number[]) {
  if (!board.length) {
    const ranks = hole.map((card) => (card % 13) + 2).sort((a, b) => b - a)
    const pair = ranks.find((rank, i) => rank === ranks[i + 1])
    return (
      (pair ? "Pair of " + multiple[pair] : single[ranks[0]] + " high") +
      (hole.length > 2 ? " · starting cards" : "")
    )
  }
  return describeScore(best(hole, board))
}

function describeScore(total: number) {
  const type = Math.floor(total / unit)
  const primaryRank = Math.floor(total / 15 ** 4) % 15,
    secondaryRank = Math.floor(total / 15 ** 3) % 15,
    high = total % 15
  switch (type) {
    case 8:
      return high === 14 ? "Royal flush" : "Straight flush · " + single[high] + " high"
    case 7:
      return "Four of a kind · " + multiple[primaryRank]
    case 6:
      return "Full house · " + multiple[primaryRank] + " over " + multiple[secondaryRank]
    case 5:
      return "Flush · " + single[primaryRank] + " high"
    case 4:
      return "Straight · " + single[high] + " high"
    case 3:
      return "Three of a kind · " + multiple[primaryRank]
    case 2:
      return "Two pair · " + multiple[primaryRank] + " and " + multiple[secondaryRank]
    case 1:
      return "Pair of " + multiple[primaryRank]
    default:
      return single[primaryRank] + " high"
  }
}
