"use client"
import { useRef, useState } from "react"
import { Eye, EyeOff } from "lucide-react"
import type { State, Command } from "../lib/engine"
type HandView = NonNullable<State["hand"]>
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

type Props = { hand: HandView; me: string; send: SendFn }

export function Personal(props: Props) {
  const seat = props.hand.seats.find((seat) => seat.id === props.me)
  return seat ? <Hand key={props.hand.num + "-" + props.me} {...props} seat={seat} /> : null
}

function Hand({ hand, send, seat }: Props & { seat: HandView["seats"][number] }) {
  const [order, setOrder] = useState(() => seat.cards.map((_, i) => i))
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
  const all = seat.shown.every(Boolean)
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
        onPointerMove={(event) => {
          const dragStart = pointer.current
          if (!dragStart || dragStart.id !== event.pointerId) return
          const delta = event.clientX - dragStart.start
          const to = Math.max(
            0,
            Math.min(order.length - 1, dragStart.from + Math.round(delta / dragStart.step)),
          )
          setOrder(shift(dragStart.original, dragStart.from, to))
          setDrag({
            i: dragStart.i,
            x: Math.max(
              -dragStart.step / 2,
              Math.min(dragStart.step / 2, delta - (to - dragStart.from) * dragStart.step),
            ),
          })
        }}
        onPointerUp={(event) => {
          if (event.pointerId === pointer.current?.id) end(false)
        }}
        onPointerCancel={() => end(true)}
        onLostPointerCapture={() => {
          if (pointer.current) end(true)
        }}
      >
        {order.map((i, slot) => {
          const label = rank(seat.cards[i]) + suit(seat.cards[i])
          const hint = seat.locked
            ? "Required reveal"
            : seat.shown[i]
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
                onKeyDown={(event) => {
                  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
                  event.preventDefault()
                  const next = slot + (event.key === "ArrowLeft" ? -1 : 1)
                  if (next >= 0 && next < order.length) setOrder(shift(order, slot, next))
                }}
                onPointerDown={(event) => {
                  const root = row.current
                  if (!root || !event.isPrimary || event.button !== 0 || pointer.current) return
                  const step =
                    root.children[1].getBoundingClientRect().left -
                    root.children[0].getBoundingClientRect().left
                  if (step <= 0) return
                  root.setPointerCapture(event.pointerId)
                  pointer.current = {
                    id: event.pointerId,
                    i,
                    from: slot,
                    start: event.clientX,
                    step,
                    original: order,
                  }
                }}
              >
                <Card id={seat.cards[i]} />
              </button>
              <button
                type="button"
                className="expose"
                aria-pressed={seat.shown[i]}
                disabled={seat.locked || !!drag}
                onClick={() =>
                  send({ type: seat.shown[i] ? "hide" : "show", num: hand.num, index: i })
                }
                aria-label={hint + " " + label}
                title={hint}
              >
                {seat.shown[i] ? <Eye /> : <EyeOff />}
              </button>
            </div>
          )
        })}
        <button
          type="button"
          className="showAll"
          disabled={seat.locked || !!drag}
          onClick={() => send({ type: all ? "hide" : "show", index: -1, num: hand.num })}
        >
          {all && !seat.locked ? <EyeOff /> : <Eye />}
          {seat.locked ? "Shown" : all ? "Hide all" : "Show all"}
        </button>
      </div>
      <div className="descriptions">
        {seat.descriptions.map((description, i) => (
          <span key={i}>
            {hand.boards.length > 1 ? i + 1 + ". " : ""}
            {description}
          </span>
        ))}
      </div>
    </div>
  )
}
