import { equity } from "./odds"
self.onmessage = (e) => {
  const { hands, boards, groups, dead } = e.data
  self.postMessage(equity(hands, boards, groups, dead))
}
