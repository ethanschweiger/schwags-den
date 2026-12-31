import { spawnSync } from "node:child_process"
import { createHash, randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

process.chdir(fileURLToPath(new URL("..", import.meta.url)))
process.umask(0o077)
const cli = "./node_modules/wrangler/bin/wrangler.js"
const localConfig = "wrangler.jsonc"
const cloudConfig = "wrangler.cloud.json"
const base = JSON.parse(readFileSync(localConfig, "utf8"))
const localOrigin = "http://127.0.0.1:5173"
const target = process.argv[2]

function wrangler(args, capture = false) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    env: {
      ...process.env,
      WRANGLER_SEND_METRICS: "false",
      WRANGLER_LOG_PATH: ".wrangler/logs",
      CLOUDFLARE_CF_FETCH_ENABLED: "false",
    },
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
    encoding: "utf8",
  })
  if (result.error) throw result.error
  if (result.status !== 0)
    throw Error("Wrangler failed. Check your account and the command output.")
  return result.stdout
}

function save(file, value) {
  writeFileSync(file, value + "\n", { mode: 0o600, flag: "wx" })
}

function verifier(key) {
  return createHash("sha256").update(key).digest("hex")
}

function local() {
  mkdirSync("private", { recursive: true, mode: 0o700 })
  const link = "private/host-link.txt"
  if (!existsSync(".dev.vars") && !existsSync(link)) {
    const key = randomBytes(32).toString("hex")
    save(link, localOrigin + "/")
    save("private/local-host-key.txt", key)
    save(".dev.vars", "HOST_SHA256=" + verifier(key))
  }
  wrangler(["d1", "migrations", "apply", "DB", "--local", "--config", localConfig])
  console.log(existsSync(link) ? "Local host shortcut in " + link : "Using your existing .dev.vars")
  wrangler([
    "dev",
    "--local",
    "--config",
    localConfig,
    "--ip",
    "127.0.0.1",
    "--port",
    "5173",
    "--inspector-port",
    "0",
  ])
}

function prepare(publish = false) {
  mkdirSync("private", { recursive: true, mode: 0o700 })
  // Persist the random name before provisioning so retries reuse the same database.
  const file = "private/cloud-name.txt"
  if (!existsSync(file)) save(file, "schwags-den-" + randomBytes(6).toString("hex"))
  const name = readFileSync(file, "utf8").trim()
  if (!/^schwags-den-[a-f0-9]{12}$/.test(name)) throw Error("Invalid local deployment name.")
  const lookup = () =>
    JSON.parse(wrangler(["d1", "list", "--json", "--config", localConfig], true)).find(
      (db) => db.name === name,
    )
  let db = lookup()
  if (!db) {
    if (existsSync(cloudConfig)) throw Error("Database missing. Check which account is signed in.")
    wrangler(["d1", "create", name, "--no-update-config", "--config", localConfig])
    db = lookup()
  }
  if (!db?.uuid) throw Error("Could not confirm the D1 database. Retry setup.")
  if (existsSync(cloudConfig)) {
    const previous = JSON.parse(readFileSync(cloudConfig, "utf8"))
    if (previous.name !== name || previous.d1_databases[0].database_id !== db.uuid)
      throw Error("The selected database changed. Check the signed-in account.")
  }
  const config = {
    ...base,
    name,
    workers_dev: publish,
    preview_urls: false,
    d1_databases: [{ binding: "DB", database_name: name, database_id: db.uuid }],
  }
  writeFileSync(cloudConfig, JSON.stringify(config, null, 2) + "\n", { mode: 0o600 })
  wrangler(["d1", "migrations", "apply", "DB", "--remote", "--config", cloudConfig])
  console.log("Database ready. Setup does not publish the game.")
}

function deploy(publish) {
  if (!existsSync(cloudConfig)) throw Error("Run npm run cloud:setup first.")
  prepare(publish)
  const { name } = JSON.parse(readFileSync(cloudConfig, "utf8"))
  const tokenFile = "private/cloud-host-key.txt"
  const verifierPath = "private/cloud-secrets.json"
  if (!existsSync(tokenFile)) {
    if (existsSync(verifierPath) || existsSync("private/cloud-host-link.txt"))
      throw Error("Restore the existing cloud host key before deploying.")
    save(tokenFile, randomBytes(32).toString("hex"))
  }
  const key = readFileSync(tokenFile, "utf8").trim()
  if (!/^[a-f0-9]{64}$/.test(key)) throw Error("Invalid cloud host key.")
  // Only the verifier goes to the Worker. Never put the host key on the command line.
  writeFileSync(verifierPath, JSON.stringify({ HOST_SHA256: verifier(key) }), { mode: 0o600 })
  const output = wrangler(["deploy", "--config", cloudConfig, "--secrets-file", verifierPath], true)
  if (!publish) {
    console.log("Worker staged with its public route and preview URLs disabled.")
    return
  }
  const url = output
    .match(/https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev\b/g)
    ?.find((value) => new URL(value).hostname.split(".")[0] === name)
  if (!url)
    throw Error("Worker uploaded. Check the workers.dev route in Cloudflare before sharing.")
  writeFileSync("private/cloud-host-link.txt", url + "/\n", { mode: 0o600 })
  console.log("Guest URL", url)
  console.log("Host shortcut saved in private/cloud-host-link.txt")
}

if (target === "local") local()
else if (target === "check") wrangler(["deploy", "--dry-run", "--config", localConfig])
else if (target === "setup") prepare()
else if (target === "stage") deploy(false)
else if (target === "deploy") deploy(true)
else throw Error("Expected local, check, setup, stage or deploy.")
