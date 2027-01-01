import { type Config, type Game, bombHand, drawGame } from "./shared.ts"

export function rotationChanged(previous: Config, next: Config) {
  return (
    previous.game !== next.game ||
    previous.orbit !== next.orbit ||
    previous.every !== next.every ||
    String(previous.mix) !== String(next.mix)
  )
}

export function rotationOrder(config: Config) {
  const position = config.mix.indexOf(config.game)
  return [...config.mix.slice(position), ...config.mix.slice(0, position)]
}

export type Schedule = {
  completed: number
  progress: number
  orbitSize: number
  funded: number
}

// A fixed bomb game replaces one slot. The next rotation step is still
// determined by the scheduled game, even when that hand used an override.
export function planHand(config: Config, state: Schedule) {
  const bomb = bombHand(config, state.completed)
  const game = bomb && config.bombGame ? config.bombGame : config.game
  const orbitSize = state.progress ? state.orbitSize : state.funded
  let progress = state.progress
  let nextGame = config.game
  if (config.mix.length && ++progress >= config.every * (config.orbit ? orbitSize : 1)) {
    nextGame = config.mix[(config.mix.indexOf(config.game) + 1) % config.mix.length]
    progress = 0
  }
  return {
    game,
    bomb,
    double: bomb && config.double && !drawGame(game),
    nextGame,
    progress,
    orbitSize,
  }
}

export function upcoming(table?: Schedule & { hand: { phase: string } | null }) {
  return {
    completed: (table?.completed ?? 0) + (table?.hand && table.hand.phase !== "done" ? 1 : 0),
    funded: Math.max(2, table?.funded ?? 0),
    progress: table?.progress ?? 0,
    orbitSize: table?.orbitSize ?? 0,
  }
}

export function preview(config: Config, state: Schedule, count = 5) {
  const cursor = { ...state }
  const options = { ...config }
  return Array.from({ length: count }, () => {
    const hand = planHand(options, cursor)
    cursor.completed++
    cursor.progress = hand.progress
    cursor.orbitSize = hand.orbitSize
    options.game = hand.nextGame
    options.bomb = false
    options.skipBomb = false
    return { game: hand.game, bomb: hand.bomb, double: hand.double }
  })
}

export function setRotation(config: Config, order: Game[]): Config {
  return { ...config, game: order[0], mix: order.length > 1 ? order : [] }
}
