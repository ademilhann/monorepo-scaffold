import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";

const PROJECT = path.resolve(import.meta.dirname, "../..");
const IMPORT = /(?:from|import)\s*\(?\s*["']([^"']+)["']/g;

test("every import names its folder, none is relative", () => {
  const files = globSync("{src,tests}/**/*.{ts,tsx}", { cwd: PROJECT });
  const relative = files.flatMap((file) =>
    [...readFileSync(path.join(PROJECT, file), "utf8").matchAll(IMPORT)]
      .map(([, name]) => name)
      .filter((name) => name?.startsWith("."))
      .map((name) => `${file} imports ${name}`),
  );
  expect(files.length).toBeGreaterThan(0);
  expect(relative).toEqual([]);
});
