import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Room tests share one Colyseus server per file; keep files isolated.
    pool: "forks",
    env: {
      // Ephemeral per test-file process (see src/db.ts) - never touches the real dinari.db.
      DINARI_DB_PATH: ":memory:",
    },
  },
});
