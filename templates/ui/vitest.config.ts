import path from "node:path";
import { defineConfig } from "vitest/config";

const from = (folder: string): string => path.resolve(import.meta.dirname, folder);

export default defineConfig({
  resolve: { alias: { "@shared": from("src/common"), "@di": from("src/di") } },
  test: { include: ["tests/unit/**/*.test.{ts,tsx}"] },
});
