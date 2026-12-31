// A low card can block two others by matching one rank and another suit.
// Try all 15 nonempty subsets instead of greedily keeping the lowest card.
export function badugi(cards: number[]) {
  let score = -1
  let best: number[] = []
  for (let mask = 1; mask < 16; mask++) {
    const subset = cards.filter((_, index) => mask & (1 << index))
    if (subset.length < best.length) continue
    const ranks = subset.map((card) => ((card % 13) + 1) % 13)
    if (
      new Set(ranks).size !== subset.length ||
      new Set(subset.map((card) => Math.floor(card / 13))).size !== subset.length
    )
      continue
    ranks.sort((a, b) => b - a)
    // A longer hand always wins. Invert each ace-low digit for the
    // high-score-wins comparison shared by payouts and showdown.
    const value = ranks.reduce((total, rank) => total * 14 + 13 - rank, 0)
    if (value > score) {
      score = value
      best = ranks
    }
  }
  const name = best.length === 4 ? "Badugi" : best.length + "-card low"
  return { score, description: name + " · " + best.map((rank) => "A23456789TJQK"[rank]).join("-") }
}
