import { useState, useRef, useEffect } from "react"

export function useNotices() {
  const [toast, note] = useState("")
  const tm = useRef(0)
  const notify = (t: string) => {
    note(t)
    clearTimeout(tm.current)
    tm.current = window.setTimeout(() => note(""), 3600)
  }
  useEffect(() => () => clearTimeout(tm.current), [])
  return { toast, note, notify }
}
