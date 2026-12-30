declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    HOST_SHA256?: string;
    SECONDARY_HOST_SHA256?: string;
    BUCKET?: R2Bucket;
  }
}
