import { score, unit } from "./cards.ts"
// Exact share of each pot. Unknown folded cards remain unknown.
// Mixed pot sizes and odd-chip awards are handled in settlement, independently of equity.
export function equity(
  hands: number[][],
  boards: number[][],
  groups: number[][],
  dead: number[] = [],
) {
  const unavailable = new Set([...hands.flat(), ...boards.flat(), ...dead])
  const deck = Array.from({ length: 52 }, (_, i) => i).filter((card) => !unavailable.has(card))
  const hold = hands[0].length === 2
  const shares = groups.map(() => hands.map(() => 0))
  const strength = hands.map(() => 0)
  const keys = Array.from({ length: 52 }, (_, i) => 5 ** (i % 13))
  const suits = Array.from({ length: 52 }, (_, i) => 1 << Math.floor(i / 13))
  const table = new Map<number, number>()
  const five = (a: number, b: number, c: number, d: number, e: number) => {
    const key = keys[a] + keys[b] + keys[c] + keys[d] + keys[e]
    let rankScore = table.get(key)
    if (rankScore === undefined) {
      rankScore = score([a % 13, (b % 13) + 13, c, d, e])
      table.set(key, rankScore)
    }
    if (suits[a] & suits[b] & suits[c] & suits[d] & suits[e])
      return rankScore + (rankScore >= 4 * unit ? 4 : 5) * unit
    return rankScore
  }
  const cache = hands.map(() => new Int32Array(52 ** 3))
  const three = (i: number, x: number, y: number, z: number) => {
    const key = (x * 52 + y) * 52 + z
    const known = cache[i][key]
    if (known) return known
    const holeCards = hands[i]
    let bestScore = 0
    for (let p = 0; p < holeCards.length; p++)
      for (let q = 0; q < p; q++)
        bestScore = Math.max(bestScore, five(x, y, z, holeCards[p], holeCards[q]))
    return (cache[i][key] = bestScore)
  }
  let total = 0
  function evalBoard(boardCards: number[]) {
    const [a, b, c, d, e] = boardCards
    const board = hold ? five(a, b, c, d, e) : 0
    for (let i = 0; i < hands.length; i++) {
      let top = Math.max(
        board,
        three(i, a, b, c),
        three(i, a, b, d),
        three(i, a, b, e),
        three(i, a, c, d),
        three(i, a, c, e),
        three(i, a, d, e),
        three(i, b, c, d),
        three(i, b, c, e),
        three(i, b, d, e),
        three(i, c, d, e),
      )
      if (hold)
        for (const x of hands[i])
          top = Math.max(
            top,
            five(a, b, c, d, x),
            five(a, b, c, e, x),
            five(a, b, d, e, x),
            five(a, c, d, e, x),
            five(b, c, d, e, x),
          )
      strength[i] = top
    }
    for (let i = 0; i < groups.length; i++) {
      let max = 0,
        winnerCount = 0
      for (const playerIndex of groups[i]) {
        if (strength[playerIndex] > max) {
          max = strength[playerIndex]
          winnerCount = 0
        }
        if (strength[playerIndex] === max) winnerCount++
      }
      for (const playerIndex of groups[i])
        if (strength[playerIndex] === max) shares[i][playerIndex] += 1 / winnerCount
    }
    total++
  }
  function visit(boardCards: number[], start: number) {
    if (boardCards.length === 5) {
      evalBoard(boardCards)
      return
    }
    for (let i = start; i <= deck.length - (5 - boardCards.length); i++) {
      boardCards.push(deck[i])
      visit(boardCards, i + 1)
      boardCards.pop()
    }
  }
  for (const boardCards of boards) visit(boardCards.slice(), 0)
  return { total, percent: shares.map((row) => row.map((share) => (100 * share) / total)) }
}
