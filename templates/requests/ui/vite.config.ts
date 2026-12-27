import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const SERVER = `http://localhost:${process.env.PORT || 8080}`;

export default defineConfig({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  build: { assetsInlineLimit: 0 },
  server: { port: 5191, proxy: { "/api": SERVER } },
  test: { environment: "jsdom", include: ["tests/unit/**/*.test.{ts,tsx}"] },
});
