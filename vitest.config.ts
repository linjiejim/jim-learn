import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    // client tests opt into jsdom per file; the account service runs in plain Node
    environment: "node",
  },
})
