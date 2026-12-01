import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts", "kit/tests/**/*.test.{ts,tsx}"],
    // client and kit page tests opt into jsdom per file; the account service runs in plain Node
    environment: "node",
  },
})
