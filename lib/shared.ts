export const felts = ["Navy", "Emerald", "Bordeaux", "Graphite", "Lagoon", "Amethyst"] as const
export const decks = ["Four color", "Classic", "Midnight", "Ivory"] as const
export const boardGames = ["Hold’em", "PLO4", "PLO5", "PLO6"] as const
export const tripleDraw = "2–7 Triple Draw"
export const games = [...boardGames, "Badugi", tripleDraw] as const
export type Game = (typeof games)[number]
export const drawGame = (game: Game) => game === "Badugi" || game === tripleDraw
export const count = (game: Game) =>
  game === "Hold’em" ? 2 : game === "Badugi" ? 4 : game === tripleDraw ? 5 : Number(game[3])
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
export type Config = typeof defaultConfig & { skipBomb?: boolean }
export const money = (amount: number) =>
  (amount / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })
export const value = (amount: number) => String(amount / 100)
export const cents = (input: string) =>
  /^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(input.trim()) ? Math.round(Number(input) * 100) : -1
export const bombHand = (config: Config, completed: number) =>
  (!drawGame(config.game) || !!config.bombGame) &&
  !config.skipBomb &&
  (config.bomb || (config.bombEvery > 0 && (completed + 1) % config.bombEvery === 0))
export const capacity = (config: Config) => (config.game === games[0] ? 9 : 6)
export const rank = (card: number) => "23456789TJQKA"[card % 13]
export const suit = (card: number) => "♠♥♦♣"[Math.floor(card / 13)]
export const roundNames = ["Preflop", "Flop", "Turn", "River"]
