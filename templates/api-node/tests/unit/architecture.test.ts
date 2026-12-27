import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";

const SOURCE = path.resolve(import.meta.dirname, "../../src");
const IMPORT = /(?:from|import)\s*\(?\s*["']([^"']+)["']/g;

const ALLOWED: Record<string, string[]> = {
  tech: [],
  tool: ["tech"],
  cs: ["tech", "tool"],
  iam: ["tech", "tool"],
  modules: ["tech", "tool", "cs", "iam"],
  api: ["tech", "tool", "cs", "iam", "modules"],
  bff: ["tech", "tool", "cs", "iam", "modules"],
};
const SLICED = ["cs", "iam", "modules"];

const files = globSync("*/**/*.ts", { cwd: SOURCE }).map((file) => file.split(path.sep).join("/"));

const importsOf = (file: string): string[] =>
  [...readFileSync(path.join(SOURCE, file), "utf8").matchAll(IMPORT)].map(([, name]) =>
    name.startsWith(".") ? path.posix.join(path.posix.dirname(file), name) : name,
  );

const ringOf = (file: string): string => file.split("/")[0];
const sliceOf = (file: string): string => file.split("/").slice(0, 2).join("/");
const isOwn = (name: string): boolean => name.endsWith(".ts");

const violations = (isAllowed: (file: string, used: string) => boolean): string[] =>
  files.flatMap((file) =>
    importsOf(file)
      .filter((used) => !isAllowed(file, used))
      .map((used) => `${file} must not import ${used}`),
  );

test("there are files to check", () => {
  expect(files.length).toBeGreaterThan(0);
});

test("dependencies point inward", () => {
  const inward = (file: string, used: string): boolean =>
    !isOwn(used) || ringOf(file) === "di" || ringOf(used) === ringOf(file) || ALLOWED[ringOf(file)].includes(ringOf(used));
  expect(violations(inward)).toEqual([]);
});

test("slices do not reach into each other", () => {
  const separate = (file: string, used: string): boolean =>
    !SLICED.includes(ringOf(file)) || ringOf(used) !== ringOf(file) || sliceOf(used) === sliceOf(file);
  expect(violations(separate)).toEqual([]);
});

test("a domain names no framework, no infrastructure and no rest type", () => {
  const pure = (file: string, used: string): boolean =>
    !file.includes("/domain/") || (isOwn(used) && !/\/(infrastructure|rest)\//.test(used));
  expect(violations(pure)).toEqual([]);
});
