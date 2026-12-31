# Architecture

Schwag’s Den supports one open poker table and one independent blackjack table. A poker code identifies a saved game. The Worker routes connections by game type, so all poker clients share one Durable Object.

## Follow a move

1. Vite serves the React entry point in [app/main.tsx](../app/main.tsx). The [poker session hook](../app/poker/usePokerSession.ts) and [blackjack page](../app/blackjack/page.tsx) use the same [socket client](../lib/socket.ts).
2. [The Worker](../worker/index.ts) accepts an upgrade at `/api/table` or `/api/blackjack`, checks a supplied origin against the request origin and routes to the named `poker` or `blackjack` object. Both endpoints also accept JSON POST requests.
3. [CardRoom](../worker/room.ts) accepts a socket frame shaped like `{id, body}`. It passes the command body to the same handler used for HTTP. [Poker](../app/api/table/route.ts) and [blackjack](../app/api/blackjack/route.ts) load the row, check permissions, apply game rules and conditionally save changes.
4. After a successful write, the handler emits an internal [update](../worker/events.ts). The object builds a separate view for each subscribed connection. A successful socket command gets an `{id, status, body}` reply. Other connections receive `{event, body}` pushes for state, lobby changes or a poker reset. Internal updates contain private state and must never be sent directly.
5. A reconnect requests the current view using the saved seat key. The client checks for an interrupted join before falling back to watching. It never replays a bet because a lost reply can follow a committed move.

## Concurrency and timers

Each object queues HTTP commands, socket messages and alarms on one promise chain. This matters because a D1 await can otherwise let a later command finish first. A rejected task releases the queue for the next one.

D1 writes compare the saved revision with the revision read for the move. A conflict triggers a bounded retry against fresh state in the request handlers. A poker action also checks the current actor, hand number and action sequence. Blackjack has a separate client-facing version so presence updates can change the database revision without invalidating a wager.

Socket attachments preserve subscriptions across hibernation. Ping and pong frames need no game update. The object schedules its next alarm at the earliest relevant deadline, including turn expiry, automatic deals, disconnected participants and idle expiry. Alarms reload D1 and use the same queue and revision guards. In the current design the poker alarm looks up the active row, while the blackjack alarm selects the fixed blackjack code.

## Privacy and authority

- The private poker host shortcut supplies a credential in the URL fragment. The client saves it locally and removes the fragment. The server checks its digest for table creation and host recovery. Recovery replaces the first player’s seat key. Ordinary host commands check membership and the first player’s identity.
- The server keeps seat keys, the poker deck and the blackjack shoe private. A room code alone grants no seat or host privileges. Treat the host shortcut, socket messages, attachments and raw D1 state as sensitive.
- [Poker views](../lib/poker/views.ts) explicitly select public fields. Opponents and spectators see `-1` for each hidden card. Only the acting player receives legal moves. Spectators have no private chat, logs, history or ledger. The host can review stats and manage stacks but receives the same card filtering.
- [Blackjack](../lib/blackjack.ts) strips seat keys and hides the second dealer card during the player phase. The dealer seat is open to join. Only the dealer can deal, draw for the house or edit player stacks.

## Storage and lifetime

[The rooms schema](../migrations/0001_rooms.sql) stores one JSON snapshot per code with a revision and a millisecond activity timestamp. The [partial index](../migrations/0002_lobby.sql) covers open poker snapshots with `single = 1`. Creation checks for an existing open table in the insert itself. An explicit close keeps the closed row out of the lobby. Blackjack uses the reserved code `BLACKJACK`.

After 30 minutes without activity, an expired poker row is deleted with a revision and timestamp guard. Blackjack resets to an empty snapshot and advances its version so stale clients cannot reuse old bets. Watching, heartbeats and timer events do not renew the idle deadline. A seated participant can explicitly keep the table open.

D1 is shared and authoritative. Durable Object storage holds alarms. A change to persisted fields must handle previous snapshots, and schema changes belong in new migration files.

## Where to change poker rules

Keep [engine.ts](../lib/engine.ts) as the entry point for callers. The modules below share plain data so tests can drive a hand without a Worker.

| Concern | Source |
| --- | --- |
| Room, player and hand types, validation, seats and ledger | [model.ts](../lib/poker/model.ts) |
| Permissions, commands, pauses and timers | [commands.ts](../lib/poker/commands.ts) |
| Deals, legal sizes, action order and runouts | [betting.ts](../lib/poker/betting.ts) |
| Pots, refunds, showdown and hand history | [settlement.ts](../lib/poker/settlement.ts) |
| 7–2 and Stand Up transfers | [side-games.ts](../lib/poker/side-games.ts) |
| Player and spectator responses | [views.ts](../lib/poker/views.ts) |

Run `npm run check` before pushing. See [integration tests](setup.md#tests) for the separate loopback checks.
