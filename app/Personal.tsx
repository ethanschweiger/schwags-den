"use client"
import { useRef, useState } from "react"
import { Eye, EyeOff } from "lucide-react"
import type { State, Command } from "../lib/engine"
type H = NonNullable<State["hand"]>
type SendFn = (data: Partial<Command>) => Promise<boolean>
export function Card({ id }: { id: number }) {
  return (
    <span
      className={
        "card " +
        (id === -2
          ? "empty"
          : id === -1
            ? "back"
            : id >= 39
              ? "green"
              : id >= 26
                ? "blue"
                : id >= 13
                  ? "red"
                  : "")
      }
    >
      {id < 0 ? (
        id === -1 ? (
          "♠"
        ) : (
          ""
        )
      ) : (
        <>
          {rank(id) === "T" ? "10" : rank(id)}
          <b>{suit(id)}</b>
        </>
      )}
    </span>
  )
}
import { rank, suit } from "../lib/shared"

type Props = { h: H; me: string; send: SendFn }

export function Personal(props: Props) {
  const seat = props.h.seats.find((s) => s.id === props.me)
  return seat ? <Hand key={props.h.num + "-" + props.me} {...props} seat={seat} /> : null
}

function Hand({ h, send, seat: s }: Props & { seat: H["seats"][number] }) {
  const [order, setOrder] = useState(() => s.cards.map((_, i) => i))
  const [drag, setDrag] = useState<{ i: number; x: number } | null>(null)
  const pointer = useRef<{
    id: number
    i: number
    from: number
    start: number
    step: number
    original: number[]
  } | null>(null)
  const row = useRef<HTMLDivElement>(null)
  const all = s.shown.every(Boolean)
  const shift = (src: number[], from: number, to: number) => {
    const result = src.slice()
    result.splice(to, 0, result.splice(from, 1)[0])
    return result
  }
  const end = (cancel: boolean) => {
    if (cancel && pointer.current) setOrder(pointer.current.original)
    pointer.current = null
    setDrag(null)
  }
  return (
    <div className="personal">
      <div
        className="row owncards"
        ref={row}
        onPointerMove={(e) => {
          const d = pointer.current
          if (!d || d.id !== e.pointerId) return
          const delta = e.clientX - d.start
          const to = Math.max(0, Math.min(order.length - 1, d.from + Math.round(delta / d.step)))
          setOrder(shift(d.original, d.from, to))
          setDrag({
            i: d.i,
            x: Math.max(-d.step / 2, Math.min(d.step / 2, delta - (to - d.from) * d.step)),
          })
        }}
        onPointerUp={(e) => {
          if (e.pointerId === pointer.current?.id) end(false)
        }}
        onPointerCancel={() => end(true)}
        onLostPointerCapture={() => {
          if (pointer.current) end(true)
        }}
      >
        {order.map((i, slot) => {
          const label = rank(s.cards[i]) + suit(s.cards[i])
          const hint = s.locked
            ? "Required reveal"
            : s.shown[i]
              ? "Hide from table"
              : "Show to table"
          return (
            <div
              key={i}
              className={"privateCard" + (drag?.i === i ? " moving" : "")}
              style={drag?.i === i ? { transform: "translate(" + drag.x + "px,-7px)" } : undefined}
            >
              <button
                type="button"
                className="grip"
                title="Drag to reorder privately"
                aria-label={label + " · drag or use left and right arrows to reorder"}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
                  e.preventDefault()
                  const next = slot + (e.key === "ArrowLeft" ? -1 : 1)
                  if (next >= 0 && next < order.length) setOrder(shift(order, slot, next))
                }}
                onPointerDown={(e) => {
                  const root = row.current
                  if (!root || !e.isPrimary || e.button !== 0 || pointer.current) return
                  const step =
                    root.children[1].getBoundingClientRect().left -
                    root.children[0].getBoundingClientRect().left
                  if (step <= 0) return
                  root.setPointerCapture(e.pointerId)
                  pointer.current = {
                    id: e.pointerId,
                    i,
                    from: slot,
                    start: e.clientX,
                    step,
                    original: order,
                  }
                }}
              >
                <Card id={s.cards[i]} />
              </button>
              <button
                type="button"
                className="expose"
                aria-pressed={s.shown[i]}
                disabled={s.locked || !!drag}
                onClick={() => send({ type: s.shown[i] ? "hide" : "show", num: h.num, index: i })}
                aria-label={hint + " " + label}
                title={hint}
              >
                {s.shown[i] ? <Eye /> : <EyeOff />}
              </button>
            </div>
          )
        })}
        <button
          type="button"
          className="showAll"
          disabled={s.locked || !!drag}
          onClick={() => send({ type: all ? "hide" : "show", index: -1, num: h.num })}
        >
          {all && !s.locked ? <EyeOff /> : <Eye />}
          {s.locked ? "Shown" : all ? "Hide all" : "Show all"}
        </button>
      </div>
      <div className="descriptions">
        {s.descriptions.map((x, i) => (
          <span key={i}>
            {h.boards.length > 1 ? i + 1 + ". " : ""}
            {x}
          </span>
        ))}
      </div>
    </div>
  )
}
