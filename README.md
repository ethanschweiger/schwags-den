<h1 align="center"><img src="public/favicon.svg" width="30" alt=""> Schwag’s Den</h1>

<p align="center">A multiplayer card room for home games with friends.<br>Texas Hold’em, pot-limit Omaha and blackjack, all with play chips.</p>

<p align="center"><a href="docs/setup.md"><strong>Run locally</strong></a> &nbsp;·&nbsp; <a href="lib/engine.ts">Poker engine</a> &nbsp;·&nbsp; <a href="tests">Tests</a></p>

![The river gives the player three aces in a sample six-player Hold’em hand. All players are fictional.](docs/table.png)

## At the table

- **Watch first.** Open an invite, follow the action and choose any open seat. Sit down mid-hand and play on the next deal.
- **Set the house rules.** Rotate between Hold’em and four-, five- or six-card Omaha. Add a straddle, schedule double-board bomb pots or run an all-in twice.
- **Review a hand.** Check the action log, see how side pots were split or download a session summary. Idle tables expire after 30 minutes. Watching alone won’t keep them open.

## Inside the game

The React client and TypeScript game engine run on Vinext, Cloudflare Workers and D1.

| Table event | What the code does |
| --- | --- |
| Two players pick the same seat | The [table API](app/api/table/route.ts) checks the saved revision before writing and rechecks the seat if another move landed first. |
| A spectator joins mid-hand | The [game engine](lib/engine.ts) builds a separate view that hides unrevealed hole cards, seat keys, chat and private stats. |
| Players reveal their hands after an all-in | A [Web Worker](lib/odds-worker.ts) calculates [equity](lib/odds.ts) across the remaining boards for each pot. |

The [hand evaluator tests](tests/poker.mjs) check all 2,598,960 five-card combinations and 7,462 distinct hand ranks. The suite also covers [spectator privacy](tests/spectator.mjs), [idle resets](tests/idle.mjs) and [sound timing](tests/sound.mjs).

## Get started

With Node.js 24 or later, run `npm ci` and `npm test`. Follow the [local setup guide](docs/setup.md) to initialize a fresh database and create your own host key.

[Audio credits](public/audio-credits.txt) · [Manrope license](public/manrope-license.txt)
