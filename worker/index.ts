import { POST as poker } from "../app/api/table/route.ts"
import { POST as blackjack } from "../app/api/blackjack/route.ts"

function error(message: string, status: number) {
  const headers = new Headers({"Cache-Control": "no-store, private"})
  if (status === 405) headers.set("Allow", "POST")
  return Response.json({error: message}, {status, headers})
}

// Static assets bypass the Worker. Only the two game APIs need compute.
export default {
  async fetch(request: Request): Promise<Response> {
    const { pathname, origin } = new URL(request.url)
    const handler = pathname === "/api/table" ? poker : pathname === "/api/blackjack" ? blackjack : null
    if (!handler) return error("Unknown route.", 404)
    if (request.method !== "POST") return error("Use POST.", 405)
    const source = request.headers.get("Origin")
    if (source && source !== origin) return error("Use the same site.", 403)
    if (Number(request.headers.get("Content-Length")) > 32768) return error("Request too large.", 413)
    try {
      return await handler(request)
    } catch {
      return error("Table temporarily unavailable. Please retry.", 500)
    }
  },
} satisfies ExportedHandler<Cloudflare.Env>
