import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { expandConfig, readRaw, readStacks } from "../lib/config.mjs";
import { writeEnvFiles } from "../lib/local-env.mjs";
import { isWindows } from "../lib/system.mjs";
import { projectsMakefile } from "../lib/repository-files.mjs";

const source = path.resolve(import.meta.dirname, "../..");
const root = mkdtempSync(path.join(tmpdir(), "local-env-"));
after(() => rmSync(root, { recursive: true }));

const configWith = (...projects) => expandConfig({ ...readRaw(source), product: { name: "shop" }, projects }, readStacks(source));
const ui = { name: "shop-ui", stack: "react", path: "code/shop/shop-ui", apps: [{ key: "web" }] };
const api = { name: "shop-api", stack: "go", path: "code/shop/shop-api" };
const file = path.join(root, ".shop/local.env");

test("a unit added later gets a free port, the frontends its address, and nothing set by hand changes", () => {
  writeEnvFiles(root, configWith(ui));
  assert.match(readFileSync(file, "utf8"), /^SHOP_UI_WEB__PORT=9080$/m);
  writeFileSync(file, `${readFileSync(file, "utf8")}MINE=1\n`);

  writeEnvFiles(root, configWith(ui, api));
  const text = readFileSync(file, "utf8");
  assert.match(text, /^SHOP_UI_WEB__PORT=9080$/m);
  assert.match(text, /^MINE=1$/m);
  assert.match(text, /^SHOP_API__PORT=9081$/m);
  assert.match(text, /^VITE_API_URL=http:\/\/localhost:9081$/m);

  writeEnvFiles(root, configWith(ui, api));
  assert.equal(readFileSync(file, "utf8"), text);
});

test("the tokens only GitHub needs have a file of their own, which keeps what is filled in", () => {
  const github = path.join(root, ".shop/github.env");
  const claude = { ...configWith(api), agents: { jobs: { implement: { tool: "claude", server: "", in_ci: true } } } };
  rmSync(github, { force: true });
  writeEnvFiles(root, { ...claude, agents: { jobs: {} } });
  assert.match(readFileSync(github, "utf8"), /^REPO_PAT=$/m);
  assert.doesNotMatch(readFileSync(github, "utf8"), /CLAUDE_CODE_OAUTH_TOKEN|RELEASE_BOT_PRIVATE_KEY/);
  if (!isWindows) assert.equal(statSync(github).mode & 0o777, 0o600);

  writeFileSync(github, readFileSync(github, "utf8").replace("REPO_PAT=", "REPO_PAT=mine"));
  writeEnvFiles(root, claude);
  assert.match(readFileSync(github, "utf8"), /^REPO_PAT=mine$/m);
  assert.match(readFileSync(github, "utf8"), /^CLAUDE_CODE_OAUTH_TOKEN=$/m);
  assert.doesNotMatch(readFileSync(path.join(root, ".shop/deploy.env"), "utf8"), /REPO_PAT/);
});

test("both ways to start a project use the same port", () => {
  assert.match(projectsMakefile(configWith(api)), /^shop-api-dev: dev-shop-api$/m);
});
