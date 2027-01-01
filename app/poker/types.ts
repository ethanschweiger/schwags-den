import { type State, type Command } from "../../lib/engine.ts"

export type Player = State["players"][number]

export type HandView = NonNullable<State["hand"]>

export type SendFn = (data: Partial<Command>) => Promise<boolean>

export type Panel =
  | ""
  | "sounds"
  | "help"
  | "settings"
  | "players"
  | "stats"
  | "log"
  | "invite"
  | "leave"
  | "void"
  | "chat"
  | "profile"
  | "name"
