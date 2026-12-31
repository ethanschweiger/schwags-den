import { type State } from "../../lib/engine.ts"
import { type Player } from "./types.ts"
import { Link2 } from "lucide-react"
import { type CSSProperties } from "react"

export function Logo() {
  return (
    <div className="logo">
      <img width="33" height="33" src="/favicon.svg" alt="" />
      Schwags Den
    </div>
  )
}

const faces = ["", "🦊", "🐯", "🐼", "🐙", "🐸", "🦁", "🐺", "🐵"]

export function Avatars({ current, choose }: { current: number; choose: (i: number) => void }) {
  return (
    <div className="seatpick">
      {faces.map((face, i) => (
        <button type="button" key={i} aria-pressed={i === current} onClick={() => choose(i)}>
          {face || "Initial"}
        </button>
      ))}
    </div>
  )
}

export function Avatar({ player }: { player: Player }) {
  return (
    <span
      className="avatar"
      style={{ "--h": parseInt(player.id.slice(0, 3), 16) % 360 } as CSSProperties}
    >
      {faces[player.avatar] || player.name.charAt(0).toUpperCase()}
    </span>
  )
}

export function Invite({ state: table, copy }: { state: State; copy: (text: string) => void }) {
  const url = location.origin + (location.search.includes("room=") ? "/?room=" + table.code : "/")
  return (
    <>
      <p>Friends can use this link to join the active table. No code needed.</p>
      <label>
        Invite link
        <div className="input">
          <input readOnly value={url} onFocus={(event) => event.target.select()} />
        </div>
      </label>
      <button className="primary" onClick={() => copy(url)}>
        <Link2 />
        Copy invite link
      </button>
    </>
  )
}
