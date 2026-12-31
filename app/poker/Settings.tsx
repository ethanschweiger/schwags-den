import { type State } from "../../lib/engine.ts"
import { felts, decks } from "../../lib/shared.ts"
import { Card } from "../Personal.tsx"
import { Options } from "./Options.tsx"
import { type SendFn } from "./types.ts"
import { useState } from "react"

export function Settings({ s, submit }: { s: State; submit: SendFn }) {
  const [c, update] = useState(s.next)
  const [appearance, toggle] = useState(false),
    [felt, pickFelt] = useState(s.felt),
    [deckStyle, pickDeck] = useState(s.deckStyle)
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
              {felts.map((v, i) => (
                <button key={v} data-felt={i} aria-pressed={felt === i} onClick={() => pickFelt(i)}>
                  <i />
                  {v}
                </button>
              ))}
            </div>
          </div>
          <div>
            <strong>Playing cards</strong>
            <div className="themeGrid deckGrid">
              {decks.map((v, i) => (
                <button
                  key={v}
                  data-deck={i}
                  aria-pressed={deckStyle === i}
                  onClick={() => pickDeck(i)}
                >
                  <Card id={25} />
                  <Card id={-1} />
                  {v}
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
          onSubmit={(e) => {
            e.preventDefault()
            submit({ type: "config", num: s.num, config: c })
          }}
        >
          <p>Game and blind changes start next hand. Timer changes apply immediately.</p>
          <Options c={c} update={update} full />
          <button className="primary">Save settings</button>
        </form>
      )}
    </>
  )
}
