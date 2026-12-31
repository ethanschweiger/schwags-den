export const felts = ["Navy", "Emerald", "Bordeaux", "Graphite", "Lagoon", "Amethyst"] as const
export const decks = ["Four color", "Classic", "Midnight", "Ivory"] as const
export const games = ["Hold’em", "PLO4", "PLO5", "PLO6"] as const
export type Game = (typeof games)[number]
export const count = (g: Game) => (g === "Hold’em" ? 2 : Number(g[3]))
export const defaultConfig = {
  game: games[0] as Game,
  sb: 50,
  bb: 100,
  timer: 0,
  mix: [] as Game[],
  every: 1,
  bomb: false,
  double: false,
  ante: 200,
  bombEvery: 0,
  orbit: false,
  bombGame: "" as Game | "",
  rabbit: false,
  seven: 0,
  stand: 0,
  forced: 0,
  straddle: false,
}
export type Config = typeof defaultConfig
export const money = (n: number) => (n / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })
export const value = (n: number) => String(n / 100)
export const cents = (s: string) =>
  /^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(s.trim()) ? Math.round(Number(s) * 100) : -1
export const bombHand = (c: Config, n: number) =>
  c.bomb || (c.bombEvery > 0 && (n + 1) % c.bombEvery === 0)
export const capacity = (c: Config) => (c.game === games[0] ? 9 : 6)
export const rank = (c: number) => "23456789TJQKA"[c % 13]
export const suit = (c: number) => "♠♥♦♣"[Math.floor(c / 13)]
export const roundNames = ["Preflop", "Flop", "Turn", "River"]
