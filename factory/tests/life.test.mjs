import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { isWindows } from "../lib/system.mjs";
import { untouched } from "./shop.mjs";

const source = path.resolve(import.meta.dirname, "../..");
const PLACES = ["factory", "scripts", "make", "Makefile", "doc", "templates", "AGENTS.md", ".gitignore", "README.md", ".githooks"];
const KEPT_OUT = /node_modules|[\\/](dist|target|\.venv)([\\/]|$)/;
const ANSWERS = `
product: { name: bakery, title: Bakery, package: com.bakery }
repository: { owner: bakery-org, name: bakery }
agents: { tools: [claude], ci_runner: claude }
projects:
  - { name: bakery-api, stack: go, path: code/bakery/bakery-api }
`;

const root = mkdtempSync(path.join(tmpdir(), "life-"));
after(() => rmSync(root, { recursive: true, force: true }));
for (const place of PLACES.filter((name) => existsSync(path.join(source, name)))) cpSync(path.join(source, place), path.join(root, place), { recursive: true, filter: (file) => !KEPT_OUT.test(file) });
writeFileSync(path.join(root, "factory.yml"), untouched);
writeFileSync(path.join(root, "answers.yml"), ANSWERS);

const node = (...args) => {
  const { status, stdout, stderr } = spawnSync("node", args, { cwd: root, encoding: "utf8", env: { ...process.env, PATH: isWindows ? process.env.PATH : `${path.dirname(process.execPath)}:/usr/bin:/bin` } });
  return { status, said: `${stdout}${stderr}` };
};

const SAY = `
import { openSession } from "./factory/lib/session.mjs";
const answers = JSON.parse(process.argv[1]);
const paint = new Proxy({}, { get: () => (text) => text });
const answer = async (question, usual) => answers[question] ?? usual;
const prompt = { isInteractive: false, isTerminal: false, paint, say() {}, tell() {}, section() {}, done() {}, answered() {}, ask: (question, { fallback = "" } = {}) => answer(question, fallback), chooseOne: (question, options, chosen) => answer(question, chosen), chooseMany: (question, options, chosen = []) => answer(question, chosen), confirm: async () => true, secret: async () => "" };
await openSession(process.cwd(), prompt).runOne(process.argv[2]);
`;

const change = (step, answers) => node("--input-type=module", "--eval", SAY, JSON.stringify(answers), step);

test("a product is created, looked at, extended with a place and an agent it did not have, and given them back", () => {
  const isThere = (file) => existsSync(path.join(root, file));
  const created = node("factory/bin/init.mjs", "--config", "answers.yml", "--skip-install");
  assert.equal(created.status, 0, created.said);
  const listed = node("factory/bin/init.mjs", "--doctor", "--list");
  assert.match(listed.said, /^Bakery: \d+ of \d+ done/);
  assert.ok(!isThere("factory/plugins/targets/railway"));

  const placed = change("places", { "Deploy to": ["railway"], "Railway environment id": "0f3c" });
  assert.equal(placed.status, 0, placed.said);
  assert.ok(isThere("factory/plugins/targets/railway/driver.sh"));
  assert.match(readFileSync(path.join(root, "factory.yml"), "utf8"), /provider: railway/);

  const extended = change("agents", { "Which AI writes the code?": ["claude", "codex"] });
  assert.equal(extended.status, 0, extended.said);
  assert.ok(isThere(".codex/config.toml") || isThere(".codex/agents"));
  assert.match(node("factory/bin/init.mjs", "--doctor", "--list").said, /Hooks in Codex/);

  const reduced = change("agents", { "Which AI writes the code?": ["claude"] });
  assert.equal(reduced.status, 0, reduced.said);
  assert.ok(!isThere(".codex"));
  assert.doesNotMatch(node("factory/bin/init.mjs", "--doctor", "--list").said, /Codex/);
  const checked = node("factory/bin/sync.mjs", "--check");
  assert.equal(checked.status, 0, checked.said);
});

test("the whole shelf fits: more projects of any kind can be added later", () => {
  const added = change("projects", { "What you want to build": ["react", "ai"], "Names of the apps": "web" });
  assert.equal(added.status, 0, added.said);
  for (const file of ["code/bakery/bakery-ui/package.json", "code/bakery/bakery-ai", "factory/skills/new-ui-page", "doc/guide/ai-assistant.md"]) assert.ok(existsSync(path.join(root, file)), file);
  assert.ok(!existsSync(path.join(root, "templates")));
});
