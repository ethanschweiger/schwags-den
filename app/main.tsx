import { createRoot } from "react-dom/client"
import "./globals.css"
import Poker from "./page"
import Blackjack from "./blackjack/page"

const blackjack = /^\/blackjack\/?$/.test(location.pathname)
if (blackjack) document.title = "Schwag’s Den | Blackjack"
createRoot(document.getElementById("root")!).render(blackjack ? <Blackjack /> : <Poker />)
