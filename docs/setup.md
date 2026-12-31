# Running Schwag’s Den

[Back to the project](../README.md)

## On your computer

Install Node.js 24 or later. From the project directory, run `npm ci` once, then `npm run dev`. This builds the app, initializes a local D1 database and serves the game on this computer. No cloud account is needed.

1. Open the URL in `private/host-link.txt` to create a poker table.
2. In a separate browser profile or private window, open [the local guest lobby](http://127.0.0.1:5173/). Join as a spectator and pick an open seat.
3. In the host window, choose **Players**, give both seats chips and start the game. [Blackjack](http://127.0.0.1:5173/blackjack) has its own table.
4. Stop the server with Ctrl+C. Run `npm run dev` again after client changes.

The local key survives restarts. If you already have a `.dev.vars` file, the startup script preserves it. Use the matching host link from your existing setup. Local database state stays in `.wrangler/`.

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

Run `npm run cloud:stage` to upload the tested build with the Worker’s public route and preview URLs disabled. Wrangler connects D1 and registers the SQLite-backed Durable Object class used for WebSockets. This creates a separate poker host key on this computer. Only its verifier goes to Cloudflare. The staging command uses the same Worker and database as a later launch.

### Publish when ready

```sh
npm run deploy
```

This runs the checks, applies pending migrations, and publishes the Worker and static files. It prints the guest URL and writes the private poker host link to `private/cloud-host-link.txt`. Reuse this checkout for updates. A GitHub push alone does not deploy the game.

Anyone who knows the public URL can open the lobby, watch an active hand and choose an open seat. Blackjack has an open dealer seat. Poker hosting requires the separate host link. Treat that link as a password. Share only the invite link copied from the game.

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
