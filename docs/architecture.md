# Architecture

Each poker or blackjack table has a separate Durable Object. Its room code selects the object, the D1 row, the WebSocket audience and the timer. The host directory reads across rooms and returns only metadata.

## Routes and API changes

[The lobby](../app/poker/Directory.tsx) accepts a room code at `/`. Poker invites use `/?room=ABC234`. Named blackjack invites use `/blackjack?room=BABC234`. The extra leading B distinguishes the two code spaces. The original default table stays at `/blackjack`.

| Request | Change for multiple tables |
| --- | --- |
| POST `/api/table` with `type: "lobby"` | The former singleton `code` is empty. The response includes `hostAllowed` and `rooms`. A verified `owner` sees entries with only `code`, `touched` and `closed` (0 or 1). Guests get an empty list. The default blackjack table is excluded. Refresh the directory to see changes. |
| POST `/api/table` with `create` | A verified host can create additional games. The server assigns a fresh six-character code and returns the host view. |
| POST `/api/blackjack` with `create` | A verified host creates an empty named table and receives its seven-character `code`. |
| Other game POSTs | Supply `code` in the JSON body or `room` in the query. The two must agree if both appear. Poker requires a code. Omitting it in blackjack selects the default. Duplicate room parameters and codes for the wrong game are rejected. |
| Poker `restore` and `reopen` | A verified host can recover any active poker table by code. The new `reopen` command restores an explicitly closed snapshot and restarts its idle deadline. Both commands replace the host seat key. |
| WebSocket upgrade | Use `/api/table?room=ABC234` or `/api/blackjack?room=BABC234`. An unqualified `/api/blackjack` still connects to the default table. |
| Socket commands and events | The connection supplies the room. An optional body code must match it. Use HTTP for the directory and creation. There is no global lobby push. A named blackjack expiry now sends `reset`, just as a poker expiry does. The default table still pushes an empty state. |

The JSON command still includes a 64-character hexadecimal `key`. Send credentials only in request bodies or command frames. New host shortcuts contain the lobby address alone. See [setup](setup.md) for key handling.

## Follow a move

1. Vite serves the React entry point in [app/main.tsx](../app/main.tsx). The [poker session hook](../app/poker/usePokerSession.ts) and [blackjack page](../app/blackjack/page.tsx) use the same [socket client](../lib/socket.ts).
2. [The Worker](../worker/index.ts) checks the origin when supplied and validates the room. It dispatches to `CARD_ROOMS.getByName(code)`, except for default blackjack, which keeps the object name `blackjack`. Socket tags bind each connection to the selected object across hibernation. Each frame must match the object’s ID.
3. [CardRoom](../worker/room.ts) accepts a socket frame shaped like `{id, body}`. It passes the command body to the same handler used for HTTP. [Poker](../app/api/table/route.ts) and [blackjack](../app/api/blackjack/route.ts) load the row, check permissions, apply game rules and conditionally save changes.
4. After a successful write, the handler emits an internal [update](../worker/events.ts). The object builds a separate view for each subscribed connection. A successful socket command gets an `{id, status, body}` reply. Other connections receive `{event, body}` pushes for state or reset. Internal updates contain private state and must never be sent directly.
5. A reconnect requests the current view using the saved seat key. The client checks for an interrupted join before falling back to watching. It never replays a bet because a lost reply can follow a committed move.

A private hand view includes `waiting` for a seat still due to act or draw. Its betting price uses the actual high bet and the seat’s remaining stack, including short blinds. The selection itself lives only in React state in the current tab. Once the player becomes the actor, the client checks the price against `legal`, waits 300 ms and sends one ordinary move with the current hand number and turn sequence. Any raise cancels an exact call, even if the stack cap stays the same. A pause, disconnect, changed hand, new round or lost eligibility clears the selection. No queued move is stored in D1 or replayed on reconnect.

## Concurrency and timers

Each object queues HTTP commands, socket messages and alarms on one promise chain. This matters because a D1 await can otherwise let a later command finish first. A rejected task releases the queue for the next one.

D1 writes compare the saved revision with the revision read for the move. A conflict triggers a bounded retry against fresh state in the request handlers. A poker action also checks the current actor, hand number and action sequence. Blackjack has a separate client-facing version so presence updates can change the database revision without invalidating a wager.

Socket attachments preserve subscriptions across hibernation. Ping and pong frames need no game update. The object schedules its next alarm at the earliest relevant deadline, including turn expiry, automatic deals, disconnected participants and idle expiry. Alarms reload D1 and use the same queue and revision guards. Each object stores its code next to its alarm so a wake with no sockets can load exactly one row by primary key. Creation uses an insert that cannot overwrite an existing code. On a collision, the Worker retries with another code.

## Privacy and authority

- [The directory](../worker/directory.ts) checks the host key against either configured verifier for listing, creation and poker host recovery. Both configured keys share the entire directory. Recovery revokes the old seat’s subscription in that room. Ordinary host commands check membership and the first player’s identity.
- The server keeps seat keys, the poker deck and the blackjack shoe private. A room code alone grants no seat or host privileges. Treat host keys, legacy shortcuts, socket messages, attachments and raw D1 state as sensitive.
- [Poker views](../lib/poker/views.ts) explicitly select public fields. Opponents and spectators see `-1` for each hidden card. Only the acting player receives legal moves. Spectators have no private chat, logs, history or ledger. The host can review stats and manage stacks but receives the same card filtering.
- [Blackjack](../lib/blackjack.ts) strips seat keys and hides the second dealer card during the player phase. The dealer seat is open to join. Only the dealer can deal, draw for the house or edit player stacks.

## Storage and lifetime

[D1](../migrations/0001_rooms.sql) stores one JSON snapshot per code with a revision and a millisecond activity timestamp. A room’s Durable Object stores routing metadata and the alarm. All tables still share the same D1 database.

- After 30 minutes without activity a named table is deleted with a revision guard. Default blackjack resets in place and advances its version so stale clients cannot reuse old bets. Watching, heartbeats and timers do not extend the deadline. A seated participant can explicitly keep the table open.
- Closing a poker table deliberately refunds a live hand, preserves its history and cancels its alarm. Closed tables remain available in the host directory. An expired game is gone.
- Browser seat keys are scoped by room. The legacy default blackjack seat and per-code poker seats retain their existing storage names.

## Upgrading an existing site

Apply [migration 0003](../migrations/0003_room_directory.sql) before switching the Worker and assets together. The migration replaces the old partial index with one ordered by recent activity and code. It leaves snapshots, revisions, deadlines and seat keys intact. Existing poker codes and the reserved `BLACKJACK` row keep working. The old `single` marker only identifies rows for an outstanding legacy poker alarm. That alarm forwards work to the code’s object through an internal route, so the new queue owns the next timer.

Expect connections to drop during an update. A pre-upgrade socket without a room tag is rejected on its next command. Refresh old tabs. A host can find the existing game under **My tables** and share its invite again. Guests who previously bookmarked only `/` need the code. Open the room invite in the original browser to resume a saved seat. Existing private shortcuts are imported by [the client](../app/main.tsx), which immediately removes the old fragment. Never share an old host shortcut.

Roll out between games when possible. An older Worker cannot address the new tables correctly, so a rollback needs a plan for any games created since the upgrade.

## Storage recommendation and limits

**Keep D1 for now.** It provides a single authoritative snapshot and a consistent host directory without a data migration. [Each database processes queries serially](https://developers.cloudflare.com/d1/platform/limits/). Concurrent games compete for that database, and each saved move or presence change rewrites a snapshot. The directory reads across rows, has no pagination and retains closed games. Track D1 query time, rows read and written, snapshot size and directory growth before changing storage. [Local timings](benchmarks.md) cannot establish production capacity.

[SQLite in each Durable Object](https://developers.cloudflare.com/durable-objects/best-practices/access-durable-objects-storage/) could keep gameplay reads and writes local to each room. It would require synchronizing a separate host directory, moving existing snapshots, handling interrupted transfers and planning backup and rollback. Revisit it if measured database contention warrants the complexity. Moving game state needs separate approval.

Free-plan limits are shared across games. Check current pricing before a long session.

- [Workers](https://developers.cloudflare.com/workers/platform/pricing/) includes 100,000 requests per day. New connections, reconnects and HTTP requests consume this budget.
- [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) includes 100,000 requests and 13,000 GB-seconds per day. Alarms and connections count. Incoming socket messages count at 20 per request. Outgoing messages are free. Object storage has separate quotas.
- [D1](https://developers.cloudflare.com/d1/platform/pricing/) includes 5 million rows read and 100,000 rows written per day, with 5 GB total storage. Index maintenance can add writes. Quota exhaustion can interrupt every table on the account.

## Tests that depended on one table

| File | Why the test changed |
| --- | --- |
| [idle.mjs](../tests/idle.mjs) | Directory reads no longer sweep a global row. Verify host visibility, cleanup by stale access and per-room alarms after hibernation. Exercise legacy alarm handoff and host-only reopening. |
| [live.mjs](../tests/live.mjs) | Replace guest discovery of the sole table with a private host listing and an empty guest list. |
| [realtime.mjs](../tests/realtime.mjs) | Create and list over HTTP, then connect by code. Check closure in the directory and resets on subscribed sockets. Exercise simultaneous tables with identical keys and reject cross-room commands. |
| [socket.mjs](../tests/socket.mjs) | The upgrade now includes only the public room code. Subscribe by watching that room and keep the reconnect and no-replay checks. |
| [worker.mjs](../tests/worker.mjs) | Replace the game-name stub with a routing probe to verify the exact object selected, including the default blackjack exception. |

## Game schedules

The [shared planner](../lib/schedule.ts) drives the five-hand preview, the table strip and the next deal. Rotation advances on deal. During a hand the preview counts that hand toward the next bomb interval, since the completed count advances only at settlement. Changing the order or cadence restarts the rotation. Editing a bounty or the timer keeps the current position.

A recurring bomb counts from the start of the session. A one-off bomb or skip clears on deal without changing the interval. Bombs follow the rotation unless a fixed game replaces that slot. The rotation continues either way. The planner applies double boards only when the resolved bomb game is Hold’em or Omaha. The hand stores that decision for settlement while the table keeps its double-board preference for later hands. The regular ante control has been retired. Saving game rules clears an older regular ante. Bomb pots keep their own amount per player.

## Pot-limit draw games

Select `Badugi` or `2–7 Triple Draw` as the game or as a rotation entry. Up to six players receive four or five private cards respectively. Ordinary hands start with blinds and pot-limit betting. For a bomb pot, each seat posts the configured amount up to its stack and goes directly to the first draw. Both paths use the same three draws and pot-limit betting after each draw. These hands have no boards, rabbit hunts or runouts.

During `phase: "draw"` the actor submits `type: "draw"` with the current `num`, `seq` and an array of distinct zero-based card indices in `choices`. An empty array stands pat. Private reordering does not change these indices. Players with no chips left still draw. A departed player stands pat, as does a timed-out player if the host chooses to advance. A draw-game reveal also requires the current sequence so an old command cannot show a new card.

The server keeps discarded cards out of views. Badugi recycles earlier rounds’ discards. Six-handed 2–7 can exhaust the stock within a single draw, so it can also use earlier players’ discards from that round if necessary. The private record of cards a seat discarded prevents dealing them back to that player. The public seat label shows the count or stand pat. Each player sees their own best hand. The Badugi evaluator tries all 15 subsets, maximizes the number of distinct ranks and suits, then compares ace-low ranks from high to low. 2–7 reverses five-card high scores with the ace-low straight disabled. Scores feed the same side-pot, split and showdown rules as the other games.

## Where to change poker rules

Keep [engine.ts](../lib/engine.ts) as the entry point for callers. The modules below share plain data so tests can drive a hand without a Worker.

| Concern | Source |
| --- | --- |
| Room, player and hand types, validation, seats and ledger | [model.ts](../lib/poker/model.ts) |
| Permissions, commands, pauses and timers | [commands.ts](../lib/poker/commands.ts) |
| Deals, legal sizes, action order and runouts | [betting.ts](../lib/poker/betting.ts) |
| Draw replacements and hand comparison | [draw.ts](../lib/poker/draw.ts), [badugi.ts](../lib/poker/badugi.ts), [cards.ts](../lib/cards.ts) |
| Pots, refunds, showdown and hand history | [settlement.ts](../lib/poker/settlement.ts) |
| 7–2 and Stand Up transfers | [side-games.ts](../lib/poker/side-games.ts) |
| Player and spectator responses | [views.ts](../lib/poker/views.ts) |

Run `npm run check` before pushing. See [integration tests](setup.md#tests) for the separate loopback checks.
