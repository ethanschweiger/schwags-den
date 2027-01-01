import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"

export default defineConfig({
  plugins: [react()],
  // Local games run through Wrangler over dist/. Keep private files out
  // of the development file server as well if someone runs Vite directly.
  server: {
    host: "127.0.0.1",
    fs: {
      deny: [
        "**/.*/**",
        "**/.env*",
        "**/.dev.vars*",
        "**/private/**",
        "**/wrangler*.json*",
        "**/*.{pem,key}",
      ],
    },
  },
  build: { outDir: "dist", sourcemap: false },
})
