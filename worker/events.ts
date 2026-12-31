import type { Room } from "../lib/engine.ts"
import type { BJ } from "../lib/blackjack.ts"

export type Update =
  | { game: "poker"; room: Room; rev: number; touched: number; created?: boolean }
  | { game: "expired"; code: string }
  | { game: "blackjack"; table: BJ; touched: number; cleared?: boolean }

export type Publish = (update: Update) => void
