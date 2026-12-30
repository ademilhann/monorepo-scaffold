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
const UNKNOWN_TO: Record<string, string[]> = {
  domain: ["infrastructure", "rest", "listener", "job"],
  infrastructure: ["rest", "listener", "job"],
  rest: ["infrastructure", "listener", "job"],
};
const HOMES: [RegExp, string][] = [
  [/CommandHandler\.ts$/, "/domain/command/handler/"],
  [/Command\.ts$/, "/domain/command/"],
  [/Repo\.ts$/, "/domain/repo/"],
  [/Criteria\.ts$/, "/domain/repo/criteria/"],
  [/QueryService\.ts$/, "/domain/service/"],
  [/Client\.ts$/, "/domain/client/"],
  [/Dao\.ts$/, "/infrastructure/"],
  [/ClientImpl\.ts$/, "/infrastructure/client/"],
  [/Controller\.ts$/, "/rest/controller/"],
  [/Manager\.ts$/, "/rest/manager/"],
  [/Req\.ts$/, "/rest/dto/req/"],
  [/Response\.ts$/, "/rest/dto/resp/"],
  [/Converter\.ts$/, "/rest/dto/converter/"],
  [/Listener\.ts$/, "/listener/"],
];
const SLICED = ["cs", "iam", "modules"];

const files = globSync("*/**/*.ts", { cwd: SOURCE }).map((file) => file.split(path.sep).join("/"));

const importsOf = (file: string): string[] =>
  [...readFileSync(path.join(SOURCE, file), "utf8").matchAll(IMPORT)].map(([, name]) =>
    name.startsWith(".") ? path.posix.join(path.posix.dirname(file), name) : name,
  );

const ringOf = (file: string): string => file.split("/")[0];
const sliceOf = (file: string): string => file.split("/").slice(0, 2).join("/");
const layerOf = (file: string): string => (ringOf(file) === "modules" ? file.split("/")[2] : "");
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

const isBridge = (file: string, used: string): boolean =>
  (file.includes("/infrastructure/client/") && layerOf(used) === "domain") ||
  (layerOf(file) === "listener" && used.includes("/domain/event/"));

test("slices reach each other through a client or a message only", () => {
  const separate = (file: string, used: string): boolean =>
    !SLICED.includes(ringOf(file)) || ringOf(used) !== ringOf(file) || sliceOf(used) === sliceOf(file) || isBridge(file, used);
  expect(violations(separate)).toEqual([]);
});

test("the layers of a slice stay apart", () => {
  const apart = (file: string, used: string): boolean => !UNKNOWN_TO[layerOf(file)]?.includes(layerOf(used));
  expect(violations(apart)).toEqual([]);
});

test("a controller only knows its manager", () => {
  const thin = (file: string, used: string): boolean => !file.includes("/rest/controller/") || layerOf(used) !== "domain";
  expect(violations(thin)).toEqual([]);
});

test("a screen of the bff reads services and never the persistence", () => {
  const reading = (file: string, used: string): boolean =>
    ringOf(file) !== "bff" || !/\/(infrastructure|domain\/repo)\//.test(used);
  expect(violations(reading)).toEqual([]);
});

test("the name of a file says where it lives", () => {
  const misplaced = files
    .filter((file) => ringOf(file) === "modules")
    .flatMap((file) =>
      HOMES.filter(([name, home]) => name.test(file) && !file.includes(home)).map(([, home]) => `${file} belongs in ${home}`),
    );
  expect(misplaced).toEqual([]);
});

test("a domain names no framework", () => {
  const pure = (file: string, used: string): boolean =>
    layerOf(file) !== "domain" || isOwn(used);
  expect(violations(pure)).toEqual([]);
});
