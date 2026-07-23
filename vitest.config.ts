import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      // `server-only` is a Next.js build-time guard; tests run outside Next.
      "server-only": path.resolve(__dirname, "tests/mocks/server-only.ts"),
      "@": __dirname,
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
