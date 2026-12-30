import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";

const PROJECT = path.resolve(import.meta.dirname, "../..");
const IMPORT = /(?:from|import)\s*\(?\s*["']([^"']+)["']/g;
const ALIASES: Record<string, string> = { "@shared/": "common/", "@di/": "di/", "@ui/": "ui/" };

const ALLOWED: Record<string, string[]> = {
  "common/core": [],
  "common/domain": ["common/core"],
  "common/infra": ["common/core", "common/domain"],
  "common/ui": ["common/core", "common/domain"],
  "common/ui/react": ["common/core", "common/domain", "common/ui"],
};
const ACCESS_LEVELS = ["admin", "public", "user", "common"];
const HOMES: [RegExp, RegExp][] = [
  [/(Repository|Port)\.ts$/, /^common\/domain\/repo\//],
  [/UseCase\.ts$/, new RegExp(`^common/domain/usecase/(${ACCESS_LEVELS.join("|")})/`)],
  [/Req\.ts$/, /^common\/domain\/model\/[^/]+\/req\//],
  [/Resp\.ts$/, /^common\/domain\/model\/[^/]+\/resp\//],
  [/DataStore\.ts$/, /^common\/infra\/datastore\//],
  [/(ViewModel|Contract)\.ts$/, /^common\/ui\/(viewmodel|react\/concurrency)\//],
  [/Page\.tsx$/, /^ui\/[^/]+\/pages\//],
];
const REACT_RING = "common/ui/react";
const EVERYTHING_SHARED = [...Object.keys(ALLOWED), "di"];

const files = globSync("{common,di,ui}/**/*.{ts,tsx}", { cwd: `${PROJECT}/src` }).map((file) => file.split(path.sep).join("/"));

const ringOf = (file: string): string => {
  if (file.startsWith(`${REACT_RING}/`)) return REACT_RING;
  const [first, second] = file.split("/");
  return first === "di" ? first : `${first}/${second}`;
};

const resolved = (name: string): string => {
  const alias = Object.keys(ALIASES).find((prefix) => name.startsWith(prefix));
  return alias ? ALIASES[alias] + name.slice(alias.length) : `package:${name}`;
};

const namesIn = (file: string): string[] =>
  [...readFileSync(path.join(PROJECT, file), "utf8").matchAll(IMPORT)].map(([, name]) => name);

const importsOf = (file: string): string[] => namesIn(`src/${file}`).map(resolved);

const isAllowed = (file: string, used: string): boolean => {
  const from = ringOf(file);
  if (used.startsWith("package:")) return !from.startsWith("common/") || from === REACT_RING;
  if (from === "di" || ringOf(used) === from) return true;
  return (ALLOWED[from] ?? EVERYTHING_SHARED).includes(ringOf(used));
};

test("dependencies point inward, apps stay apart and the kernel uses no package", () => {
  const violations = files.flatMap((file) =>
    importsOf(file)
      .filter((used) => !isAllowed(file, used))
      .map((used) => `${file} must not import ${used}`),
  );
  expect(files.length).toBeGreaterThan(0);
  expect(violations).toEqual([]);
});

test("a view file never reaches past its view model", () => {
  const reaching = files
    .filter((file) => file.endsWith(".tsx"))
    .filter((file) => importsOf(file).some((used) => /^common\/(infra|domain\/usecase)\//.test(used)));
  expect(reaching).toEqual([]);
});

test("portable code uses nothing that was made for the browser", () => {
  const isWebOnly = (file: string): boolean => /\/web\//.test(file) || !file.startsWith("common/") || file.startsWith(`${REACT_RING}/`);
  const reaching = files
    .filter((file) => !isWebOnly(file))
    .filter((file) => importsOf(file).some((used) => /^common\/.*\/web\//.test(used)));
  expect(reaching).toEqual([]);
});

test("the name of a file says where it lives", () => {
  const misplaced = files.flatMap((file) =>
    HOMES.filter(([name, home]) => name.test(file) && !home.test(file)).map(([, home]) => `${file} belongs in ${home.source}`),
  );
  expect(misplaced).toEqual([]);
});

test("every import names its folder, none is relative", () => {
  const relative = globSync("{src,tests}/**/*.{ts,tsx}", { cwd: PROJECT }).flatMap((file) =>
    namesIn(file)
      .filter((name) => name.startsWith("."))
      .map((name) => `${file} imports ${name}`),
  );
  expect(relative).toEqual([]);
});
