import { createRoot } from "react-dom/client"
import "./globals.css"
import Poker from "./page"
import Blackjack from "./blackjack/page"

// Import existing shortcuts once. New shortcuts never encode credentials in a URL.
const legacy = new URLSearchParams(location.hash.slice(1)).get("host")
if (location.hash) history.replaceState(null, "", location.pathname + location.search)
if (legacy && /^[a-f0-9]{64}$/.test(legacy)) localStorage.setItem("sd-owner", legacy)
const blackjack = /^\/blackjack\/?$/.test(location.pathname)
if (blackjack) document.title = "Schwag’s Den | Blackjack"
createRoot(document.getElementById("root")!).render(blackjack ? <Blackjack /> : <Poker />)
