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

export function useTableAudio(s: State) {
  const [mute, setMute] = useState(() => localStorage.getItem("rc-quiet") === "yes")
  const [volume, volumeTo] = useState(soundVolume),
    [options, show] = useState(false)
  const last = useRef(s.hand)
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
    const plan = tableSounds(last.current, s.hand)
    last.current = s.hand
    if (!mute && !options) void playHits(plan)
  }, [s.hand, mute, options])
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
