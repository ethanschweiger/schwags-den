# Running Schwag’s Den

[Back to the project](../README.md)

## On your computer

Install Node.js 24 or later. From the project directory, run `npm ci` once, then `npm run dev`. This builds the app, initializes a local D1 database and serves the game on this computer. No cloud account is needed.

1. Open [the local lobby](http://127.0.0.1:5173/) or the address in `private/host-link.txt`. Choose **Host**, paste the key from `private/local-host-key.txt` and select **View my tables**.
2. Choose **New table**, select a game and create it. Share the table invite or its code. The plain site address opens the lobby.
3. In a separate browser profile or private window, follow the invite or type the room code under **Join**. In poker, enter a display name, join as a spectator and pick an open seat.
4. In the host window, choose **Players**, give both seats chips and start the game. For blackjack, anyone with the invite can take the dealer seat. [Default blackjack](http://127.0.0.1:5173/blackjack) remains available without a code.
5. Stop the server with Ctrl+C. Run `npm run dev` again after client changes.

The local key survives restarts. Existing `.dev.vars` and shortcuts are preserved. For an older installation, use your existing private shortcut once in a trusted browser. The app imports its key and strips the fragment. Keep the original shortcut private. Local data stays in `.wrangler/`.

### Returning to a table

Open a saved invite in the same browser to resume your seat. **My tables** lists all named tables for the configured hosts. **Open** on a poker table takes over its host seat and signs out the previous host session for that room. **Reopen** restores a deliberately closed poker table with its history. Closing refunds an unfinished hand. After 30 minutes of inactivity an open named table is erased and cannot be reopened. The default blackjack table resets in place.

Keys are stored in this browser. **Forget host key** removes the directory credential from this browser. A saved poker host seat still has its usual controls. Use a private window on a shared computer and close all private windows when done.

## Cloudflare Free

Use a [Cloudflare account](https://developers.cloudflare.com/fundamentals/account/create-account/) on the Workers Free plan. Choose a neutral subdomain under Workers & Pages when prompted. The account subdomain appears in the guest URL. The included Workers subdomain is sufficient for this setup.

### Prepare the database

Run these commands from the same checkout. Complete the browser login for the account you intend to use.

```sh
npm run cloud:login
npm run cloud:setup
```

Setup creates a dedicated D1 database with a random name and applies the schema. It leaves the site offline. Running setup again reuses the same database. Local games and host keys stay on this computer.

### Stage offline

Run `npm run cloud:stage` to upload the tested build with the Worker’s public route and preview URLs disabled. Wrangler connects D1 and registers the SQLite-backed Durable Object class used for WebSockets. This creates a separate host key on this computer. The deployment stores only its verifier as a Worker secret. The staging command uses the same Worker and database as a later launch.

### Publish when ready

```sh
npm run deploy
```

This runs the checks, applies pending migrations, and publishes the Worker and static files. It prints the guest URL and saves the same public address in `private/cloud-host-link.txt`. Enter the separate key from `private/cloud-host-key.txt` under **Host**. Reuse this checkout for updates. A GitHub push alone does not deploy the game.

Guests can open the lobby and default blackjack table. Anyone who knows a named table’s code can open that game. Share only the invite copied from the game. Never share host keys, old private shortcuts or seat keys. Read the [upgrade notes](architecture.md#upgrading-an-existing-site) before updating a running site.

To take the game offline again, run `npm run cloud:stage`. This keeps the database and disables the default public route. If you added custom domains or routes independently, remove those in the Cloudflare dashboard as well. A later `npm run deploy` re-enables the default public route.

### Usage limits

The [Workers Free plan](https://developers.cloudflare.com/workers/platform/pricing/) includes 100,000 Worker requests per day across the account. Each browser opens a WebSocket for the game. Moves and table updates travel over that connection. Opening a tab or reconnecting starts a new request.

[Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) have separate request, duration and storage limits. Cloudflare counts the initial connection and charges one request per 20 incoming WebSocket messages. Outgoing messages are free. [WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) lets an idle room sleep while clients stay connected.

[D1 has separate limits](https://developers.cloudflare.com/d1/platform/pricing/) on reads, writes and storage. Free limits can interrupt play. Check usage in the dashboard before long sessions. Hosting terms can change.

## Private files

Keep `private/`, `.dev.vars`, `wrangler.cloud.json` and `.wrangler/` out of Git and public storage. Back up the first three securely before changing computers. The generated configuration contains the database ID. The Worker receives a SHA-256 verifier of the cloud host key. Only `dist/` is served as static files.

## Tests

`npm test` runs local tests with synthetic data. `npm run check` also checks Prettier formatting, Oxlint and TypeScript, builds the client and runs a Wrangler dry run.

Run `npm run format` to apply formatting. GitHub Actions runs `npm ci` and `npm run check` on Node 24 for pushes and pull requests. The workflow has read-only repository permissions and no deployment step.

For integration tests, use an empty, disposable loopback server and set `TEST_OWNER` to its local host key. Both scripts change table state. Run `node tests/realtime.mjs` to exercise WebSocket updates, private cards, reconnection, turn expiry and blackjack. Run `node tests/live.mjs` to test six-player scenarios through the HTTP API.

Use a fresh local database for each script. See [local benchmarks](benchmarks.md) for the separate 1, 10 and 50 table load tests.
