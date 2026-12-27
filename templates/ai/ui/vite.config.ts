import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const SERVER = `http://localhost:${process.env.PORT || 8080}`;

export default defineConfig({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  server: { port: 5190, proxy: { "/api": SERVER } },
  test: { include: ["tests/**/*.test.{ts,tsx}"] },
});
