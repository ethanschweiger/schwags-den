import { equity } from "./odds"
self.onmessage = (event) => {
  const { hands, boards, groups, dead } = event.data
  self.postMessage(equity(hands, boards, groups, dead))
}
