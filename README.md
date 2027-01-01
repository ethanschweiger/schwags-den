<h1 align="center"><img src="public/favicon.svg" width="30" alt=""> Schwag’s Den</h1>

<p align="center">A multiplayer card room for home games with friends.<br>Texas Hold’em, pot-limit Omaha, pot-limit Badugi, pot-limit 2–7 Triple Draw and blackjack, all with play chips.</p>

<p align="center"><a href="docs/setup.md"><strong>Run locally</strong></a> &nbsp;·&nbsp; <a href="docs/setup.md#cloudflare-free">Host on Cloudflare</a> &nbsp;·&nbsp; <a href="docs/architecture.md">Architecture</a> &nbsp;·&nbsp; <a href="lib/engine.ts">Poker engine</a> &nbsp;·&nbsp; <a href="tests">Tests</a></p>

![The river gives the player three aces in a sample six-player Hold’em hand. All players are fictional.](docs/table.png)

## At the table

- **Run several tables.** Hosts can create poker and blackjack tables, copy a room invite and return to saved games from **My tables**. Guests can also enter the room code.
- **Watch first.** Open an invite, follow the action and choose any open seat. Sit down mid-hand and play on the next deal.
- **Set the house rules.** Rotate between Hold’em, four-, five- or six-card Omaha, Badugi and 2–7 Triple Draw. Schedule bomb pots for any game, add a straddle or run an all-in twice. For a bomb on every hand in a mix, choose **Every hand** and **Follow the rotation**. Double boards apply only to Hold’em and Omaha. Badugi and 2–7 go straight to draw one, with pot-limit betting after each draw.
- **Play triple-draw Badugi.** Keep or replace up to four cards per draw. Aim for four different ranks and suits, with aces low.
- **Play 2–7 Triple Draw.** Draw up to five cards each round. Aces play high, straights and flushes count against you, and an unsuited 7-5-4-3-2 wins against any other ranks.
- **Review a hand.** Check the action log, see how side pots were split or download a session summary. Idle tables expire after 30 minutes. Watching alone won’t keep them open.

## Inside the game

The React client connects over [WebSockets](lib/socket.ts) through a [Cloudflare Worker](worker/index.ts). Each table has a [Durable Object](worker/room.ts) that processes moves in order, saves state in D1 and sends each viewer a personalized update. Server alarms handle turn timers and idle resets even when everyone has closed the tab.

| Table event | What the code does |
| --- | --- |
| Two players pick the same seat | The [table API](app/api/table/route.ts) checks the saved revision before writing and rechecks the seat if another move landed first. |
| A spectator joins mid-hand | The [game engine](lib/engine.ts) builds a separate view that hides unrevealed hole cards, seat keys, chat and private stats. |
| A connection drops during a bet | The client reconnects and requests the latest view for that seat. It never resends a bet automatically. |
| Players reveal their hands after an all-in | A [Web Worker](lib/odds-worker.ts) calculates [equity](lib/odds.ts) across the remaining boards for each pot. |

The [hand evaluator tests](tests/poker.mjs) check all 2,598,960 five-card combinations and 7,462 distinct hand ranks. The suite also covers [blackjack payouts](tests/blackjack.mjs), [side games](tests/side-games.mjs), [spectator privacy](tests/spectator.mjs), [idle resets](tests/idle.mjs) and [sound timing](tests/sound.mjs).

## Get started

Use Node.js 24 or later. From a fresh clone, run the following commands.

```sh
npm ci
npm run dev
```

Open the URL in `private/host-link.txt`, choose **Host** and enter the key from `private/local-host-key.txt`. Share only the table invite or room code. Use the [setup guide](docs/setup.md) for multiplayer testing, deployment and free plan limits. Run `npm run check` to test the game and verify the deployment bundle without publishing.

[Local load tests](docs/benchmarks.md) · [Audio credits](public/audio-credits.txt) · [Manrope license](public/manrope-license.txt)
