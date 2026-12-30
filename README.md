# Schwag’s Den

A multiplayer card room for play chips. Poker guests enter as spectators and can choose any open seat. The host can run Hold’em or four-, five-, and six-card Omaha. Blackjack has a separate table at `/blackjack`. Inactive tables expire after 30 minutes.

## Local setup

Use Node.js 24 or later with npm. The app runs on Vinext and a Cloudflare Worker. A local D1 database holds table state. The example manifest supplies the `DB` binding without linking to a hosted project.

Run these commands from the project root. The last command creates the schema in a fresh local database. Run it only once per database.

```sh
npm ci
npm test
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_lethal_beyonder.sql
```

## Poker host access

Poker hosting starts locked. To create a new local host key, run this command from a fresh checkout. It stores a verifier in `.dev.vars` and the private shortcut in `private/host-link.txt`. Both are ignored by Git. The command refuses to overwrite existing files.

```sh
node --input-type=module -e '
import {randomBytes, createHash} from "node:crypto"
import {mkdirSync, writeFileSync, existsSync} from "node:fs"
const token = randomBytes(32).toString("hex")
const hash = createHash("sha256").update(token).digest("hex")
const link = "private/host-link.txt"
if (existsSync(".dev.vars") || existsSync(link)) throw Error("Local setup already exists")
mkdirSync("private", {recursive:true, mode:0o700})
const options = {flag:"wx", mode:0o600}
writeFileSync(link, "http://127.0.0.1:5173/#host=" + token + "\n", options)
writeFileSync(".dev.vars", "HOST_SHA256=" + hash + "\n", options)
'
```

Start the server with `npm run dev -- --hostname 127.0.0.1`. Open the shortcut privately on the host’s device. The browser stores host access locally. Use the invite button to share a guest link.

For deployment, use a separate random 32-byte token encoded as lowercase hex. Set the Worker secret `HOST_SHA256` to the lowercase SHA-256 digest of that hex **text**. The optional `SECONDARY_HOST_SHA256` allows a second host key. Keep the tokens, verifiers, local database, and deployment-specific `.openai/hosting.json` out of Git.

## Testing and credits

`npm test` runs local poker, seating, audio, idle reset, and host access tests. The separate `tests/live.mjs` script changes table state and requires a disposable test environment.

See [audio credits](public/audio-credits.txt) and the [Manrope license](public/manrope-license.txt).
