import { type Config, defaultConfig } from "../../lib/shared.ts"
import { Logo } from "./Identity.tsx"
import { Options } from "./Options.tsx"
import { type SendFn, type Panel } from "./types.ts"
import { Coins, CircleHelp, UserRound, Eye } from "lucide-react"
import { useState, useEffect } from "react"

export function Lobby({
  send,
  busy,
  open,
  invite,
  allowed,
}: {
  allowed: boolean
  send: SendFn
  busy: boolean
  open: (panel: Panel) => void
  invite: string
}) {
  const [config, update] = useState<Config>(defaultConfig),
    join = !!invite,
    code = invite,
    [name, setName] = useState("")
  useEffect(() => {
    setName(localStorage.getItem("rc-name") || "")
  }, [])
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
          <button className="helpBtn" onClick={() => open("help")}>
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
        <form
          className="setup"
          onSubmit={async (event) => {
            event.preventDefault()
            if (!name.trim()) return
            await send(
              join
                ? { type: "watch", name: name.trim(), code }
                : { type: "create", config: config, name: name.trim() },
            )
          }}
        >
          <h2>{join ? "Join the table" : allowed ? "Host a table" : "Waiting for the host"}</h2>
          {!join && !allowed ? (
            <p>The table will appear here automatically when the host opens it.</p>
          ) : (
            <>
              {join && (
                <p className="watchNote">
                  You’ll start as a spectator. Pick an open seat at the table whenever you’re ready
                  to play.
                </p>
              )}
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
              {!join && <Options config={config} update={update} />}
              <button className="primary big" disabled={busy || !name.trim()}>
                {join ? (
                  <>
                    <Eye />
                    Join table
                  </>
                ) : (
                  "Create table"
                )}
              </button>
            </>
          )}
        </form>
      </section>
    </main>
  )
}
