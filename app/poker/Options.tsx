import { value, cents, type Config, capacity, games, type Game } from "../../lib/shared.ts"
import {
  Coins,
  UsersRound,
  SlidersHorizontal,
  ChevronDown,
  Timer,
  Repeat2,
  Bomb,
} from "lucide-react"
import { type ReactNode, useState } from "react"

function Toggle({
  on,
  change,
  children,
}: {
  on: boolean
  change: (v: boolean) => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className="toggle"
      role="switch"
      aria-checked={on}
      onClick={() => change(!on)}
    >
      <span>{children}</span>
      <i />
    </button>
  )
}

function NumberBox({
  label,
  n,
  set,
  decimal = false,
  min = 1,
  max = 100,
}: {
  label: string
  n: number
  set: (n: number) => void
  decimal?: boolean
  min?: number
  max?: number
}) {
  return (
    <label>
      {label}
      <div className="input">
        {decimal && <Coins />}
        <input
          type="number"
          step={decimal ? "0.01" : "1"}
          min={decimal ? min / 100 : min}
          max={decimal ? 100000000 : max}
          required
          defaultValue={decimal ? value(n) : n}
          onChange={(e) => set(decimal ? cents(e.target.value) : Number(e.target.value))}
        />
      </div>
    </label>
  )
}

export function Options({
  c,
  update,
  full = false,
}: {
  c: Config
  update: (c: Config) => void
  full?: boolean
}) {
  const [more, expand] = useState(full)
  const set = (patch: Partial<Config>) => update({ ...c, ...patch })
  return (
    <>
      <div>
        <div className="row apart label">
          Game type{" "}
          <small>
            <UsersRound />
            {capacity(c)} max
          </small>
        </div>
        <div className="games">
          {games.map((g) => (
            <button
              type="button"
              key={g}
              aria-pressed={c.game === g}
              onClick={() =>
                set({ game: g, mix: c.mix.length && !c.mix.includes(g) ? [...c.mix, g] : c.mix })
              }
            >
              {g}
            </button>
          ))}
        </div>
      </div>
      <div className="two">
        <NumberBox label="Small blind" decimal n={c.sb} set={(sb) => set({ sb })} />
        <NumberBox label="Big blind" decimal n={c.bb} set={(bb) => set({ bb })} />
      </div>
      {!full && (
        <button
          type="button"
          className="advanced"
          aria-expanded={more}
          onClick={() => expand(!more)}
        >
          <SlidersHorizontal />
          More settings
          <ChevronDown />
        </button>
      )}
      {more && (
        <div className="details">
          <Toggle on={!!c.timer} change={(v) => set({ timer: v ? 30 : 0 })}>
            <Timer />
            Turn timer
          </Toggle>
          {!!c.timer && (
            <>
              <NumberBox
                label="Seconds per turn"
                min={5}
                max={600}
                n={c.timer}
                set={(timer) => set({ timer })}
              />
              <small>Pauses for the host when time runs out.</small>
            </>
          )}
          <Toggle
            on={!!c.mix.length}
            change={(v) => set({ mix: v ? [c.game, games[c.game === games[0] ? 1 : 0]] : [] })}
          >
            <Repeat2 />
            Game rotation
          </Toggle>
          {!!c.mix.length && (
            <>
              <div className="games">
                {games.map((g) => (
                  <button
                    type="button"
                    key={g}
                    aria-pressed={c.mix.includes(g)}
                    onClick={() => {
                      if (g !== c.game)
                        set({
                          mix: c.mix.includes(g) ? c.mix.filter((x) => x !== g) : [...c.mix, g],
                        })
                    }}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <small>{c.mix.join(" → ")}</small>
              <Toggle on={c.orbit} change={(orbit) => set({ orbit })}>
                Count dealer orbits
              </Toggle>
              <NumberBox
                label={c.orbit ? "Orbits per game" : "Hands per game"}
                n={c.every}
                set={(every) => set({ every })}
              />
            </>
          )}
          <Toggle on={c.bomb} change={(bomb) => set({ bomb })}>
            <Bomb />
            Bomb pot next hand
          </Toggle>
          <Toggle on={!!c.bombEvery} change={(v) => set({ bombEvery: v ? 5 : 0 })}>
            <Repeat2 />
            Recurring bomb pots
          </Toggle>
          {!!c.bombEvery && (
            <NumberBox
              label="Every N hands"
              n={c.bombEvery}
              set={(bombEvery) => set({ bombEvery })}
            />
          )}
          {(c.bomb || !!c.bombEvery) && (
            <>
              <NumberBox
                label="Bomb ante per player"
                decimal
                n={c.ante}
                set={(ante) => set({ ante })}
              />
              <Toggle on={c.double} change={(double) => set({ double })}>
                Double board
              </Toggle>
            </>
          )}
          <label>
            Bomb pot game
            <select
              value={c.bombGame}
              onChange={(e) => set({ bombGame: e.target.value as Game | "" })}
            >
              <option value="">Current game</option>
              {games.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <Toggle on={c.rabbit} change={(rabbit) => set({ rabbit })}>
            Rabbit hunting
          </Toggle>
          {c.rabbit && (
            <small>
              After an early fold, show the remaining board cards automatically and save them in
              hand history.
            </small>
          )}
          <Toggle on={!!c.seven} change={(v) => set({ seven: v ? 2 * c.bb : 0 })}>
            7–2 offsuit · Hold’em
          </Toggle>
          {!!c.seven && (
            <NumberBox
              label="Bounty from each player"
              n={c.seven}
              decimal
              set={(seven) => set({ seven })}
            />
          )}
          <Toggle on={!!c.stand} change={(v) => set({ stand: v ? 2 * c.bb : 0 })}>
            Stand Up
          </Toggle>
          {!!c.stand && (
            <NumberBox
              label="Bounty per seated winner"
              n={c.stand}
              decimal
              set={(stand) => set({ stand })}
            />
          )}
          <Toggle on={c.straddle} change={(straddle) => set({ straddle })}>
            UTG straddle · 2 BB with 3+ players
          </Toggle>
          <Toggle
            on={!!c.forced}
            change={(v) => set({ forced: v ? Math.max(1, Math.round(c.bb / 5)) : 0 })}
          >
            Regular ante
          </Toggle>
          {!!c.forced && (
            <NumberBox
              label="Ante per player"
              decimal
              n={c.forced}
              set={(forced) => set({ forced })}
            />
          )}
        </div>
      )}
    </>
  )
}
