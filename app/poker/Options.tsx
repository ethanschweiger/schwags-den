import {
  value,
  cents,
  type Config,
  capacity,
  games,
  boardGames,
  type Game,
} from "../../lib/shared.ts"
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
  change: (enabled: boolean) => void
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
  amount,
  set,
  decimal = false,
  min = 1,
  max = 100,
}: {
  label: string
  amount: number
  set: (amount: number) => void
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
          defaultValue={decimal ? value(amount) : amount}
          onChange={(event) =>
            set(decimal ? cents(event.target.value) : Number(event.target.value))
          }
        />
      </div>
    </label>
  )
}

export function Options({
  config,
  update,
  full = false,
}: {
  config: Config
  update: (config: Config) => void
  full?: boolean
}) {
  const [more, expand] = useState(full)
  const set = (patch: Partial<Config>) => update({ ...config, ...patch })
  return (
    <>
      <div>
        <div className="row apart label">
          Game type{" "}
          <small>
            <UsersRound />
            {capacity(config)} max
          </small>
        </div>
        <div className="games">
          {games.map((game) => (
            <button
              type="button"
              key={game}
              aria-pressed={config.game === game}
              onClick={() =>
                set({
                  game: game,
                  mix:
                    config.mix.length && !config.mix.includes(game)
                      ? [...config.mix, game]
                      : config.mix,
                })
              }
            >
              {game}
            </button>
          ))}
        </div>
      </div>
      {config.game === "Badugi" && (
        <small>
          Pot limit · Four private cards, three draws. Aces low. Board-only rules are skipped on
          Badugi hands.
        </small>
      )}
      <div className="two">
        <NumberBox label="Small blind" decimal amount={config.sb} set={(sb) => set({ sb })} />
        <NumberBox label="Big blind" decimal amount={config.bb} set={(bb) => set({ bb })} />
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
          <Toggle on={!!config.timer} change={(enabled) => set({ timer: enabled ? 30 : 0 })}>
            <Timer />
            Turn timer
          </Toggle>
          {!!config.timer && (
            <>
              <NumberBox
                label="Seconds per turn"
                min={5}
                max={600}
                amount={config.timer}
                set={(timer) => set({ timer })}
              />
              <small>Pauses for the host when time runs out.</small>
            </>
          )}
          <Toggle
            on={!!config.mix.length}
            change={(enabled) =>
              set({ mix: enabled ? [config.game, games[config.game === games[0] ? 1 : 0]] : [] })
            }
          >
            <Repeat2 />
            Game rotation
          </Toggle>
          {!!config.mix.length && (
            <>
              <div className="games">
                {games.map((game) => (
                  <button
                    type="button"
                    key={game}
                    aria-pressed={config.mix.includes(game)}
                    onClick={() => {
                      if (game !== config.game)
                        set({
                          mix: config.mix.includes(game)
                            ? config.mix.filter((option) => option !== game)
                            : [...config.mix, game],
                        })
                    }}
                  >
                    {game}
                  </button>
                ))}
              </div>
              <small>{config.mix.join(" → ")}</small>
              <Toggle on={config.orbit} change={(orbit) => set({ orbit })}>
                Count dealer orbits
              </Toggle>
              <NumberBox
                label={config.orbit ? "Orbits per game" : "Hands per game"}
                amount={config.every}
                set={(every) => set({ every })}
              />
            </>
          )}
          {config.game !== "Badugi" && (
            <>
              <Toggle on={config.bomb} change={(bomb) => set({ bomb })}>
                <Bomb />
                Bomb pot next hand
              </Toggle>
              <Toggle
                on={!!config.bombEvery}
                change={(enabled) => set({ bombEvery: enabled ? 5 : 0 })}
              >
                <Repeat2 />
                Recurring bomb pots
              </Toggle>
              {!!config.bombEvery && (
                <NumberBox
                  label="Every N hands"
                  amount={config.bombEvery}
                  set={(bombEvery) => set({ bombEvery })}
                />
              )}
              {(config.bomb || !!config.bombEvery) && (
                <>
                  <NumberBox
                    label="Bomb ante per player"
                    decimal
                    amount={config.ante}
                    set={(ante) => set({ ante })}
                  />
                  <Toggle on={config.double} change={(double) => set({ double })}>
                    Double board
                  </Toggle>
                </>
              )}
              <label>
                Bomb pot game
                <select
                  value={config.bombGame}
                  onChange={(event) => set({ bombGame: event.target.value as Game | "" })}
                >
                  <option value="">Current game</option>
                  {boardGames.map((game) => (
                    <option key={game}>{game}</option>
                  ))}
                </select>
              </label>
              <Toggle on={config.rabbit} change={(rabbit) => set({ rabbit })}>
                Rabbit hunting
              </Toggle>
              {config.rabbit && (
                <small>
                  After an early fold, show the remaining board cards automatically and save them in
                  hand history.
                </small>
              )}
              <Toggle
                on={!!config.seven}
                change={(enabled) => set({ seven: enabled ? 2 * config.bb : 0 })}
              >
                7–2 offsuit · Hold’em
              </Toggle>
              {!!config.seven && (
                <NumberBox
                  label="Bounty from each player"
                  amount={config.seven}
                  decimal
                  set={(seven) => set({ seven })}
                />
              )}
            </>
          )}
          <Toggle
            on={!!config.stand}
            change={(enabled) => set({ stand: enabled ? 2 * config.bb : 0 })}
          >
            Stand Up
          </Toggle>
          {!!config.stand && (
            <NumberBox
              label="Bounty per seated winner"
              amount={config.stand}
              decimal
              set={(stand) => set({ stand })}
            />
          )}
          <Toggle on={config.straddle} change={(straddle) => set({ straddle })}>
            UTG straddle · 2 BB with 3+ players
          </Toggle>
          <Toggle
            on={!!config.forced}
            change={(enabled) =>
              set({ forced: enabled ? Math.max(1, Math.round(config.bb / 5)) : 0 })
            }
          >
            Regular ante
          </Toggle>
          {!!config.forced && (
            <NumberBox
              label="Ante per player"
              decimal
              amount={config.forced}
              set={(forced) => set({ forced })}
            />
          )}
        </div>
      )}
    </>
  )
}
