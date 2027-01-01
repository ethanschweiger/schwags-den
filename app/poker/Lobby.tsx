import { Logo } from "./Identity.tsx"
import { type SendFn, type Panel } from "./types.ts"
import { Coins, CircleHelp, UserRound, Eye } from "lucide-react"
import { useState, type ReactNode } from "react"

export function LobbyLayout({ help, children }: { help: () => void; children: ReactNode }) {
  return (
    <main className="lobby">
      <header>
        <Logo />
        <div className="row">
          <a className="modeLink" href="/blackjack" target="_blank" rel="noopener">
            Blackjack
          </a>
          <span className="playOnly">
            <Coins />
            Play chips only
          </span>
          <button className="helpBtn" onClick={help}>
            <CircleHelp />
            How to play
          </button>
        </div>
      </header>
      <section className="home">
        <div className="hero">
          <h1>
            Poker night,
            <br />
            <em>your rules.</em>
          </h1>
          <div className="photo">
            <img src="/lobby.png" alt="A pair of aces and stacks of purple and lime poker chips" />
          </div>
        </div>
        {children}
      </section>
    </main>
  )
}
export function Lobby({
  send,
  open,
  busy,
  invite,
}: {
  send: SendFn
  open: (panel: Panel) => void
  busy: boolean
  invite: string
}) {
  const [name, setName] = useState(() => localStorage.getItem("rc-name") || "")
  return (
    <LobbyLayout help={() => open("help")}>
      <form
        className="setup"
        onSubmit={(event) => {
          event.preventDefault()
          if (name.trim()) void send({ type: "watch", name: name.trim(), code: invite })
        }}
      >
        <h2>Join table {invite}</h2>
        <p className="watchNote">
          You’ll start as a spectator. Pick an open seat whenever you’re ready to play.
        </p>
        <label>
          Your name
          <div className="input">
            <UserRound />
            <input
              placeholder="Enter your name"
              autoComplete="nickname"
              value={name}
              required
              maxLength={18}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
        </label>
        <button className="primary big" disabled={busy || !name.trim()}>
          <Eye />
          Join table
        </button>
        <a className="modeLink" href="/">
          Choose another table
        </a>
      </form>
    </LobbyLayout>
  )
}
