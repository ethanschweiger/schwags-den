import { POST as lobby } from "../app/api/table/route.ts"
import { blackjackCode, DEFAULT_BLACKJACK, pokerCode } from "../lib/rooms.ts"
import { newCode, owner } from "./directory.ts"
export { CardRoom } from "./room.ts"

function error(message: string, status: number) {
  const headers = new Headers({ "Cache-Control": "no-store, private" })
  if (status === 405) headers.set("Allow", "GET, POST")
  return Response.json({ error: message }, { status, headers })
}

export default {
  async fetch(request: Request, env: Cloudflare.Env): Promise<Response> {
    const url = new URL(request.url)
    const blackjack = url.pathname === "/api/blackjack"
    if (!blackjack && url.pathname !== "/api/table") return error("Unknown route.", 404)
    const upgrade = request.headers.get("Upgrade")?.toLowerCase() === "websocket"
    if (upgrade ? request.method !== "GET" : request.method !== "POST")
      return error("Use POST.", 405)
    const origin = request.headers.get("Origin")
    if (origin && origin !== url.origin) return error("Use the same site.", 403)
    if (Number(request.headers.get("Content-Length")) > 32768)
      return error("Request too large.", 413)
    const requested = url.searchParams.get("room")
    if (url.searchParams.getAll("room").length > 1) return error("Ambiguous room.", 400)
    try {
      let body
      if (!upgrade) {
        if (!request.headers.get("content-type")?.startsWith("application/json"))
          return error("Use JSON.", 400)
        const raw = await request.text()
        if (raw.length > (blackjack ? 32768 : 6500)) return error("Request too large.", 413)
        try {
          body = JSON.parse(raw)
        } catch {
          return error("Invalid JSON.", 400)
        }
        if (typeof body?.key !== "string" || !/^[a-f0-9]{64}$/.test(body.key))
          return error(blackjack ? "Invalid session." : "Invalid seat key.", 400)
        if (body.type === "lobby" && !blackjack && !requested)
          return lobby(
            new Request(url, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: raw,
            }),
          )
        if (requested !== null && body.code !== undefined && body.code !== requested)
          return error("Room mismatch.", 400)
      }
      const creating = body?.type === "create"
      if (creating && !(await owner(body.owner))) return error("Host access required.", 403)
      if (creating && requested !== null) return error("Create from the lobby.", 400)
      // Only the server chooses codes. D1's primary key arbitrates concurrent allocations.
      for (let attempt = 0; attempt < 4; attempt++) {
        const code = creating
          ? newCode(blackjack)
          : (requested ?? body?.code ?? (blackjack ? DEFAULT_BLACKJACK : undefined))
        if (blackjack ? code !== DEFAULT_BLACKJACK && !blackjackCode(code) : !pokerCode(code))
          return error("Invalid or missing room code.", 400)
        const name = code === DEFAULT_BLACKJACK ? "blackjack" : code
        const stub = env.CARD_ROOMS.getByName(name)
        if (upgrade) return stub.fetch(request)
        if (body.type === "lobby") return error("Use the lobby endpoint.", 400)
        url.searchParams.set("room", code)
        const response = await stub.fetch(
          new Request(url, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ...body, code }),
          }),
        )
        if (!creating || response.status !== 409) return response
      }
      return error("Unable to allocate a room. Try again.", 409)
    } catch {
      return error("Table temporarily unavailable. Please retry.", 500)
    }
  },
} satisfies ExportedHandler<Cloudflare.Env>
