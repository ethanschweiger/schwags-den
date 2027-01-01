import { type State } from "../../lib/engine.ts"
import {
  soundVolume,
  silence,
  setVolume,
  unlock,
  tableSounds,
  playHits,
} from "../../lib/table-sound.ts"
import { useState, useRef, useEffect } from "react"

export function useTableAudio(table: State) {
  const [mute, setMute] = useState(() => localStorage.getItem("rc-quiet") === "yes")
  const [volume, volumeTo] = useState(soundVolume),
    [options, show] = useState(false)
  const last = useRef(table.hand)
  const quiet = (yes: boolean) => {
    localStorage.setItem("rc-quiet", yes ? "yes" : "no")
    setMute(yes)
    if (yes) silence()
    else {
      if (!volume) {
        setVolume(70)
        volumeTo(70)
      }
      unlock()
    }
  }
  useEffect(() => {
    const plan = tableSounds(last.current, table.hand)
    last.current = table.hand
    if (!mute && !options) void playHits(plan)
  }, [table.hand, mute, options])
  useEffect(() => {
    const hide = () => {
      if (document.hidden) silence()
    }
    document.addEventListener("visibilitychange", hide)
    return () => {
      document.removeEventListener("visibilitychange", hide)
      silence()
    }
  }, [])
  return { mute, quiet, volume, volumeTo, options, show }
}
