import { useState, useRef, useEffect } from "react"

export function useNotices() {
  const [toast, note] = useState("")
  const timeout = useRef(0)
  const notify = (message: string) => {
    note(message)
    clearTimeout(timeout.current)
    timeout.current = window.setTimeout(() => note(""), 3600)
  }
  useEffect(() => () => clearTimeout(timeout.current), [])
  return { toast, note, notify }
}
