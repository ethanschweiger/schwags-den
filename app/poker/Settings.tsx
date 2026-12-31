import { type State } from "../../lib/engine.ts"
import { felts, decks } from "../../lib/shared.ts"
import { Card } from "../Personal.tsx"
import { Options } from "./Options.tsx"
import { type SendFn } from "./types.ts"
import { useState } from "react"

export function Settings({ table, submit }: { table: State; submit: SendFn }) {
  const [config, update] = useState({ ...table.next, forced: 0 })
  const [appearance, toggle] = useState(false),
    [felt, pickFelt] = useState(table.felt),
    [deckStyle, pickDeck] = useState(table.deckStyle)
  return (
    <>
      <div className="tabs">
        <button aria-pressed={!appearance} onClick={() => toggle(false)}>
          Game rules
        </button>
        <button aria-pressed={appearance} onClick={() => toggle(true)}>
          Table & cards
        </button>
      </div>
      {appearance ? (
        <div className="vertical">
          <div className="sample" data-felt={felt} data-deck={deckStyle}>
            <div className="miniFelt">
              {[12, 24, 36, 48, -1].map((id) => (
                <Card key={id} id={id} />
              ))}
            </div>
          </div>
          <div>
            <strong>Table felt</strong>
            <div className="themeGrid">
              {felts.map((label, i) => (
                <button
                  key={label}
                  data-felt={i}
                  aria-pressed={felt === i}
                  onClick={() => pickFelt(i)}
                >
                  <i />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <strong>Playing cards</strong>
            <div className="themeGrid deckGrid">
              {decks.map((label, i) => (
                <button
                  key={label}
                  data-deck={i}
                  aria-pressed={deckStyle === i}
                  onClick={() => pickDeck(i)}
                >
                  <Card id={25} />
                  <Card id={-1} />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <button
            className="primary"
            onClick={() => submit({ type: "appearance", felt, deckStyle })}
          >
            Apply to everyone
          </button>
        </div>
      ) : (
        <form
          className="vertical"
          onSubmit={(event) => {
            event.preventDefault()
            submit({ type: "config", num: table.num, config: config })
          }}
        >
          <Options config={config} update={update} table={table} />
          <small>
            Changes start next hand. The timer updates immediately.
            {!!table.next.forced && " Saving removes the regular ante."}
          </small>
          <button className="primary">Save settings</button>
        </form>
      )}
    </>
  )
}
