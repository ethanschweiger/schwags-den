# Local move latency

These measurements describe a local Wrangler simulation on macOS arm64 with Node 24.24.0. They do not predict production capacity.

Each table has two WebSocket clients. After one warm-up hand per table, the clients call and check through ten complete heads-up Hold’em hands. Each table runs independently with one move in flight. The clock starts just before sending an action and stops after parsing its successful reply. This includes local D1, the competing socket’s broadcast work and client scheduling. It excludes setup, dealing, cleanup and time for React to paint. Percentiles use nearest rank across all successful actions. A failed setup, command or cleanup fails the run.

| Build | Tables | Moves | p50 (ms) | p95 (ms) | Errors |
| --- | ---: | ---: | ---: | ---: | ---: |
| Before routing changes, commit 363e9a6 | 1 | 80 | 1.63 | 2.40 | 0 |
| Room routing | 1 | 80 | 1.56 | 2.24 | 0 |
| Room routing | 10 | 800 | 11.84 | 18.86 | 0 |
| Room routing | 50 | 4,000 | 55.59 | 115.11 | 0 |

The two one-table samples are too small to establish a speedup. At 50 tables, 100 sockets share the same local machine, load generator and emulated database. Latency rises with concurrency even though commands queue separately per table. These runs do not measure cross-region delay, real D1 contention or free-plan exhaustion.

Use a disposable, empty local server with its matching local key in `TEST_OWNER`. Run `node tests/load.mjs http://127.0.0.1:5173 1`. Replace the final number with `10` or `50` to change concurrency. Use the additional argument `legacy` only with the pre-change server. The script closes its own tables. Start with fresh local storage for each measurement.
