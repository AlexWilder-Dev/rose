import { defineConfig } from "vitest/config";

// The worker's crypto and scheduling code is plain WebCrypto, so Node is enough.
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
