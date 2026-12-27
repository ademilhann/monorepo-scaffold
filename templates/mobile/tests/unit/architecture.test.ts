import { globSync, readFileSync } from "node:fs";
import path from "node:path";

const PROJECT = path.resolve(__dirname, "../..");
const PATHS: Record<string, string[]> = JSON.parse(readFileSync(path.join(PROJECT, "tsconfig.json"), "utf8")).compilerOptions.paths;
const IMPORT = /(?:from|import|require)\s*\(?\s*["']([^"']+)["']/g;

const ALLOWED: Record<string, string[]> = {
  domain: ["domain", "shared"],
  infra: ["infra", "domain", "shared"],
  "ui/kit": ["ui/kit", "shared"],
  "ui/features": ["ui/features", "ui/kit", "domain", "shared"],
  di: ["di", "domain", "infra", "ui/kit", "ui/features", "shared"],
  app: ["app", "di", "domain", "ui/kit", "ui/features", "shared"],
};
const WITHOUT_PACKAGES = ["domain"];
const WEB_ONLY = /^@shared\/(ui\/react\/|.*\/web\/)|^react-dom(\/|$)/;

const files = globSync("{app,src}/**/*.{ts,tsx}", { cwd: PROJECT }).map((file) => file.split(path.sep).join("/"));

const ringOf = (file: string): string => {
  const [first, second, third] = file.split("/");
  if (first === "app") return first;
  return second === "ui" ? `ui/${third}` : second;
};

const sourceOf = (name: string): string | undefined => {
  if (name.startsWith("@shared/")) return "shared";
  const alias = Object.entries(PATHS).find(([key]) => name.startsWith(key.replace("*", "")));
  return alias && ringOf(name.replace(alias[0].replace("*", ""), alias[1][0].replace("./", "").replace("*", "")));
};

const namesIn = (file: string): string[] =>
  [...readFileSync(path.join(PROJECT, file), "utf8").matchAll(IMPORT)].map(([, name]) => name);

const isAllowed = (file: string, name: string): boolean => {
  if (WEB_ONLY.test(name)) return false;
  const ring = ringOf(file);
  const source = sourceOf(name);
  return source ? ALLOWED[ring].includes(source) : !WITHOUT_PACKAGES.includes(ring);
};

test("dependencies point inward and nothing made for the browser is used", () => {
  const violations = files.flatMap((file) =>
    namesIn(file)
      .filter((name) => !isAllowed(file, name))
      .map((name) => `${file} must not import ${name}`),
  );
  expect(files.length).toBeGreaterThan(0);
  expect(violations).toEqual([]);
});

test("every import names its folder, none is relative", () => {
  const relative = globSync("{app,src,tests}/**/*.{ts,tsx}", { cwd: PROJECT }).flatMap((file) =>
    namesIn(file)
      .filter((name) => name.startsWith("."))
      .map((name) => `${file} imports ${name}`),
  );
  expect(relative).toEqual([]);
});
