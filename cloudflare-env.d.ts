declare namespace Cloudflare {
  interface Env {
    DB: D1Database
    CARD_ROOMS: DurableObjectNamespace
    HOST_SHA256?: string
    SECONDARY_HOST_SHA256?: string
  }
}
