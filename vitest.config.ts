import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [tailwindcss()],
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    // Headroom above findBy/waitFor defaults so slow CI workers do not hit the
    // test timeout before the assertion timeout.
    testTimeout: 10_000,
    pool: "forks",
    isolate: true,
    include: ["app/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
    exclude: [
      "**/node_modules/**",
      "**/build/**",
      "**/.react-router/**",
      "**/app/components/ui/**",
    ],
  },
});
