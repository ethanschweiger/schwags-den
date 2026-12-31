import {
  value,
  cents,
  type Config,
  tripleDraw,
  drawGame,
  money,
  games,
  boardGames,
  type Game,
} from "../../lib/shared.ts"
import {
  Coins,
  ArrowUp,
  ArrowDown,
  X,
  Plus,
  Layers,
  Trophy,
  SlidersHorizontal,
  ChevronDown,
  Repeat2,
  Bomb,
} from "lucide-react"
import { type ReactNode, useState } from "react"
import {
  preview,
  rotationChanged,
  rotationOrder,
  setRotation,
  upcoming,
} from "../../lib/schedule.ts"
import type { State } from "../../lib/engine.ts"
import "./options.css"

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

type OptionsProps = { config: Config; update: (config: Config) => void; table?: State }

function GamePicker({ config, update }: OptionsProps) {
  const order = rotationOrder(config)
  const rotating = !!order.length
  const available = games.filter((game) => !order.includes(game))
  const [saved, remember] = useState<Game[]>([])
  function switchMode() {
    if (rotating) {
      remember(order)
      update(setRotation(config, [config.game]))
    } else {
      const others = saved.filter((game) => game !== config.game)
      update(
        setRotation(config, [
          config.game,
          ...(others.length ? others : [config.game === games[0] ? games[1] : games[0]]),
        ]),
      )
    }
  }
  function move(index: number, direction: number) {
    const target = index + direction
    const next = [...order]
    next[index] = order[target]
    next[target] = order[index]
    update(setRotation(config, next))
  }
  return (
    <>
      <div className="ruleModes" role="group" aria-label="Game format">
        <button type="button" aria-pressed={!rotating} onClick={() => rotating && switchMode()}>
          Single game
        </button>
        <button type="button" aria-pressed={rotating} onClick={() => !rotating && switchMode()}>
          <Repeat2 />
          Rotation
        </button>
      </div>
      {rotating ? (
        <>
          <ol className="gameOrder">
            {order.map((game, index) => (
              <li key={game}>
                <b>{index + 1}</b>
                <strong>{game}</strong>
                <button
                  type="button"
                  aria-label={"Move " + game + " earlier"}
                  disabled={!index}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp />
                </button>
                <button
                  type="button"
                  aria-label={"Move " + game + " later"}
                  disabled={index === order.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown />
                </button>
                <button
                  type="button"
                  aria-label={"Remove " + game}
                  onClick={() =>
                    update(
                      setRotation(
                        config,
                        order.filter((item) => item !== game),
                      ),
                    )
                  }
                >
                  <X />
                </button>
              </li>
            ))}
          </ol>
          {!!available.length && (
            <div className="addGames">
              {available.map((game) => (
                <button
                  type="button"
                  key={game}
                  aria-label={"Add " + game}
                  onClick={() => update(setRotation(config, [...order, game]))}
                >
                  <Plus />
                  {game}
                </button>
              ))}
            </div>
          )}
          <div className="two">
            <NumberBox
              label="Switch every"
              amount={config.every}
              set={(every) => update({ ...config, every })}
            />
            <label>
              Count by
              <select
                value={config.orbit ? "orbit" : "hand"}
                onChange={(event) => update({ ...config, orbit: event.target.value === "orbit" })}
              >
                <option value="hand">Hands</option>
                <option value="orbit">Dealer orbits</option>
              </select>
            </label>
          </div>
          <small>
            Play from the top, then repeat.{" "}
            {config.orbit && "One orbit is a trip around the table."}
          </small>
        </>
      ) : (
        <>
          <div className="pickGames">
            {games.map((game) => (
              <button
                type="button"
                key={game}
                aria-pressed={game === config.game}
                onClick={() => update(setRotation(config, [game]))}
              >
                {game}
              </button>
            ))}
          </div>
          <small>
            {config.game === games[0]
              ? "No limit · 2 cards · Up to 9 players"
              : drawGame(config.game)
                ? config.game === tripleDraw
                  ? "Pot limit · 5 cards · 3 draws · Aces high · Up to 6 players"
                  : "Pot limit · 4 cards · 3 draws · Aces low · Up to 6 players"
                : "Pot limit · Use 2 hole cards and 3 board cards · Up to 6 players"}
          </small>
        </>
      )}
    </>
  )
}

function HandPreview({ config, table }: Pick<OptionsProps, "config" | "table">) {
  const cursor = upcoming(table)
  if (table && rotationChanged(table.next, config)) cursor.progress = 0
  const [page, changePage] = useState(0)
  const offset = page * 5
  const hands = preview(config, cursor, offset + 5).slice(offset)
  return (
    <section className="handPreview" aria-label="Upcoming hands">
      <div className="row apart">
        <strong>
          {page ? "Hands " + (offset + 1) + "–" + (offset + 5) + " ahead" : "Next 5 hands"}
        </strong>
        <div>
          <button type="button" disabled={!page} onClick={() => changePage(0)}>
            Next 5
          </button>
          <button type="button" aria-label="Show later hands" onClick={() => changePage(page + 1)}>
            Later →
          </button>
        </div>
      </div>
      <ol aria-live="polite">
        {hands.map((hand, index) => (
          <li key={index} className={hand.bomb ? "isBomb" : ""}>
            <span>#{(table?.num ?? 0) + offset + index + 1}</span>
            <b title={hand.game}>{hand.game === tripleDraw ? "2–7 TD" : hand.game}</b>
            <span>
              {hand.bomb ? (
                <>
                  <Bomb />
                  {hand.double ? "Double" : "Bomb"}
                </>
              ) : (
                "Regular"
              )}
            </span>
          </li>
        ))}
      </ol>
      {config.orbit && !!config.mix.length && (
        <small>Estimate with {cursor.funded} active players.</small>
      )}
    </section>
  )
}

const bombModes = ["Off", "Next only", "Interval", "Every hand"]
function BombOptions({ config, update }: OptionsProps) {
  const set = (patch: Partial<Config>) => update({ ...config, ...patch })
  const mode = config.bombEvery === 1 ? 3 : config.bombEvery ? 2 : config.bomb ? 1 : 0
  const hasDraw = [config.game, ...config.mix].some(drawGame)
  const drawOnly = !config.mix.length && drawGame(config.game)
  return (
    <>
      <div className="ruleModes bombModes" role="group" aria-label="Bomb pot frequency">
        {bombModes.map((label, index) => (
          <button
            type="button"
            key={label}
            aria-pressed={mode === index}
            onClick={() => {
              if (mode === index) return
              set({
                bomb: index === 1,
                bombEvery: index === 2 ? 5 : index === 3 ? 1 : 0,
                skipBomb: false,
                bombGame: drawOnly && !config.bombGame ? games[0] : config.bombGame,
              })
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {!!mode && (
        <>
          <div className={mode === 2 ? "two" : ""}>
            {mode === 2 && (
              <NumberBox
                label="Every (hands)"
                min={2}
                amount={config.bombEvery}
                set={(bombEvery) => set({ bombEvery: Math.max(2, bombEvery), skipBomb: false })}
              />
            )}
            <NumberBox
              label="Chips per player"
              decimal
              amount={config.ante}
              set={(ante) => set({ ante })}
            />
          </div>
          <label>
            Bomb pot game
            <select
              value={config.bombGame}
              onChange={(event) => set({ bombGame: event.target.value as Game | "" })}
            >
              {!drawOnly && (
                <option value="">
                  {config.mix.length ? "Follow the rotation" : "Same as the table"}
                </option>
              )}
              {boardGames.map((game) => (
                <option key={game}>{game}</option>
              ))}
            </select>
          </label>
          <Toggle on={config.double} change={(double) => set({ double })}>
            Double board
          </Toggle>
          {mode === 2 && (
            <Toggle on={config.bomb} change={(bomb) => set({ bomb, skipBomb: false })}>
              Also bomb the next hand
            </Toggle>
          )}
          {config.skipBomb && (
            <Toggle on change={() => set({ skipBomb: false })}>
              Skip the next bomb
            </Toggle>
          )}
          <small>
            {mode === 2 && "Count from the start of the session. "}
            {config.bombGame
              ? "A bomb replaces that slot with " + config.bombGame + ". The rotation keeps moving."
              : hasDraw
                ? "Draw games skip bombs. Choose a specific bomb game to replace those hands."
                : "Everyone chips in and betting starts on the flop."}
          </small>
        </>
      )}
    </>
  )
}

export function Options({ config, update, table }: OptionsProps) {
  const [section, open] = useState("Games")
  const set = (patch: Partial<Config>) => update({ ...config, ...patch })
  const order = rotationOrder(config)
  const bomb =
    config.bombEvery === 1
      ? "Every hand"
      : config.bombEvery
        ? "Every " + config.bombEvery + " hands"
        : config.bomb
          ? "Next only"
          : "Off"
  const side = [config.seven && "7–2", config.stand && "Stand Up"].filter(Boolean).join(" + ")
  const extras = [
    money(config.sb) + " / " + money(config.bb),
    config.timer && config.timer + "s",
    config.straddle && "Straddle",
    config.rabbit && "Rabbit",
  ]
    .filter(Boolean)
    .join(" · ")
  const canHoldem = [config.game, ...config.mix, config.bombGame].includes(games[0])
  const panels = [
    {
      title: "Games",
      icon: <Layers />,
      summary: order.length ? order.join(" → ") : config.game,
      content: (
        <GamePicker
          config={config}
          update={(next) => {
            if (
              drawGame(next.game) &&
              !next.mix.length &&
              (next.bomb || next.bombEvery) &&
              !next.bombGame
            )
              next.bombGame = games[0]
            update(next)
          }}
        />
      ),
    },
    {
      title: "Bomb pots",
      icon: <Bomb />,
      summary:
        bomb +
        (config.bomb || config.bombEvery
          ? (config.bombGame ? " · " + config.bombGame : "") + (config.double ? " · Double" : "")
          : ""),
      content: <BombOptions config={config} update={update} />,
    },
    {
      title: "Side games",
      icon: <Trophy />,
      summary: side || "Off",
      content: (
        <>
          <Toggle on={!!config.seven} change={(on) => set({ seven: on ? config.bb * 2 : 0 })}>
            7–2 offsuit
          </Toggle>
          <small>
            Win Hold’em with 7–2 offsuit to collect from each opponent.
            {!canHoldem && " Add Hold’em to use this bounty."}
          </small>
          {!!config.seven && (
            <NumberBox
              label="Chips from each player"
              amount={config.seven}
              decimal
              set={(seven) => set({ seven: Math.max(1, seven) })}
            />
          )}
          <Toggle on={!!config.stand} change={(on) => set({ stand: on ? config.bb * 2 : 0 })}>
            Stand Up
          </Toggle>
          <small>Win a hand to sit down. The last player standing pays the others.</small>
          {!!config.stand && (
            <NumberBox
              label="Chips per seated winner"
              amount={config.stand}
              decimal
              set={(stand) => set({ stand: Math.max(1, stand) })}
            />
          )}
        </>
      ),
    },
    {
      title: "Blinds & extras",
      icon: <SlidersHorizontal />,
      summary: extras,
      content: (
        <>
          <div className="two">
            <NumberBox label="Small blind" decimal amount={config.sb} set={(sb) => set({ sb })} />
            <NumberBox label="Big blind" decimal amount={config.bb} set={(bb) => set({ bb })} />
          </div>
          <Toggle on={!!config.timer} change={(on) => set({ timer: on ? 30 : 0 })}>
            Turn timer
          </Toggle>
          {!!config.timer && (
            <NumberBox
              label="Seconds per turn"
              min={5}
              max={600}
              amount={config.timer}
              set={(timer) => set({ timer: Math.max(1, timer) })}
            />
          )}
          <Toggle on={config.straddle} change={(straddle) => set({ straddle })}>
            UTG straddle
          </Toggle>
          <small>Twice the big blind with at least three players on regular hands.</small>
          <Toggle on={config.rabbit} change={(rabbit) => set({ rabbit })}>
            Rabbit hunting
          </Toggle>
          <small>Show the remaining board after an early fold.</small>
        </>
      ),
    },
  ]
  return (
    <div className="ruleEditor">
      <HandPreview
        key={[
          config.game,
          order.join(),
          config.every,
          config.orbit,
          config.bombEvery,
          config.bomb,
          config.bombGame,
          config.double,
        ].join()}
        config={config}
        table={table}
      />
      {panels.map(({ title, icon, summary, content }) => {
        const expanded = section === title
        return (
          <div className="rulePanel" key={title}>
            <button
              type="button"
              className="ruleHeading"
              aria-expanded={expanded}
              onClick={() => open(expanded ? "" : title)}
            >
              {icon}
              <span>
                {title}
                <small>{summary}</small>
              </span>
              <ChevronDown />
            </button>
            <div className="ruleBody" hidden={!expanded} onInvalidCapture={() => open(title)}>
              {content}
            </div>
          </div>
        )
      })}
    </div>
  )
}
