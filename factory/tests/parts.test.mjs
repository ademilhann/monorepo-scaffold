import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { previewOf, saveFactory } from "../lib/factory-changes.mjs";
import { brokenLinksIn, isRead } from "../lib/docs.mjs";
import { conditionsIn } from "../lib/only.mjs";
import { chosenIn, isWritten, partsToChange, viewOf } from "../lib/parts.mjs";
import { KINDS, readPlugins } from "../lib/plugins.mjs";
import { applyAnswers, syncAll } from "../lib/setup.mjs";
import { entriesIn, filesBelow, SHELF } from "../lib/shelf.mjs";
import { untouched } from "./shop.mjs";
import { load } from "../vendor/js-yaml.mjs";
import { readRaw } from "../lib/config.mjs";

const source = path.resolve(import.meta.dirname, "../..");
const PLACES = ["factory", "scripts", "make", "doc", "templates", "AGENTS.md", ".gitignore", "factory.yml", ".github", "README.md"];
const KEPT_OUT = /node_modules|\/(dist|target|\.venv)(\/|$)/;
const OTHERS = /cursor|codex|gemini|gitlab|railway|coolify|kubernetes|kotlin|\bexpo\b|ollama|openai/i;

const BAKERY = {
  product: { name: "bakery", title: "Bakery", package: "com.bakery" },
  repository: { owner: "bakery-org", name: "bakery", host: "github" },
  agents: { tools: ["claude"], ci_runner: "claude" },
  registry: { provider: "ghcr" },
  targets: {},
  projects: [{ name: "bakery-api", stack: "go", path: "code/bakery/bakery-api" }],
};

const openBakery = async () => {
  const root = mkdtempSync(path.join(tmpdir(), "bakery-"));
  after(() => rmSync(root, { recursive: true, force: true }));
  for (const place of PLACES.filter((name) => existsSync(path.join(source, name)))) cpSync(path.join(source, place), path.join(root, place), { recursive: true, filter: (file) => !KEPT_OUT.test(file) });
  writeFileSync(path.join(root, "factory.yml"), untouched);
  await applyAnswers(root, BAKERY);
  return root;
};

const bakery = await openBakery();
const read = (root, file) => readFileSync(path.join(root, file), "utf8");
const isThere = (root, file) => existsSync(path.join(root, file));

test("a product holds only the documents and the parts of what was chosen", () => {
  for (const place of ["agents/cursor", "agents/codex", "hosts/gitlab", "targets/railway", "databases/postgres", "packs/expo"]) assert.ok(!isThere(bakery, `factory/plugins/${place}`), place);
  for (const place of ["templates", "factory/tests", "doc/guide/gitlab.md", "doc/guide/mobile.md", "factory/skills/new-ui-page", "factory/roles/reviewer-react.md", "make/kubernetes.mk"]) assert.ok(!isThere(bakery, place), place);
  for (const place of ["factory/plugins/agents/claude", "factory/plugins/hosts/github", "factory/skills/new-api-slice", "factory/roles/reviewer-go.md"]) assert.ok(isThere(bakery, place), place);
});

test("no text a person or an agent reads names what was not chosen", () => {
  const places = ["doc", "factory/skills", "factory/roles", "AGENTS.md", "README.md", "factory.yml", ".github", "make"];
  const naming = places
    .flatMap((place) => filesBelow(bakery, place))
    .flatMap((file) => read(bakery, file).split("\n").map((line) => `${file}: ${line}`))
    .filter((line) => OTHERS.test(line) || /<!-- (only|line)|%% line:/.test(line));
  assert.deepEqual(naming, []);
});

test("a new product is settled: nothing is left to bring or to take away", () => {
  assert.deepEqual(partsToChange(bakery, readRaw(bakery)), []);
});

test("choosing something later brings its parts, and a preview leaves nothing behind", async () => {
  const root = await openBakery();
  const changes = { "agents.tools": ["claude", "cursor"] };
  const { files, problems } = await previewOf(root, { changes });
  assert.deepEqual(problems, []);
  assert.ok(files.some(({ kind, file }) => kind === "create" && file === "factory/plugins/agents/cursor"));
  assert.ok(files.some(({ file }) => file.startsWith(".cursor/")));
  assert.ok(!isThere(root, "factory/plugins/agents/cursor"));
  await saveFactory(root, { changes });
  assert.ok(isThere(root, "factory/plugins/agents/cursor/files.mjs"));
  assert.ok(isThere(root, ".cursor/agents/security.md"));
  assert.match(read(root, "doc/guide/coding-agents.md"), /Cursor/);
  await saveFactory(root, { changes: { "agents.tools": ["claude"] } });
  assert.ok(!isThere(root, "factory/plugins/agents/cursor"));
  assert.ok(!isThere(root, ".cursor"));
  assert.doesNotMatch(read(root, "doc/guide/coding-agents.md"), /Cursor/);
});

test("what a person changed stays theirs", async () => {
  const root = await openBakery();
  writeFileSync(path.join(root, "AGENTS.md"), `${read(root, "AGENTS.md")}\nOur own rule.\n`);
  writeFileSync(path.join(root, "doc/guide/coding-agents.md"), "# Ours\n");
  await saveFactory(root, { changes: { "agents.tools": ["claude", "cursor"] } });
  writeFileSync(path.join(root, "factory/plugins/agents/cursor/agent.sh"), "ours\n");
  await saveFactory(root, { changes: { "agents.tools": ["claude"] } });
  assert.match(read(root, "AGENTS.md"), /Our own rule/);
  assert.equal(read(root, "doc/guide/coding-agents.md"), "# Ours\n");
  assert.equal(read(root, "factory/plugins/agents/cursor/agent.sh"), "ours\n");
});

test("a skill pack of the product's own never goes on the shelf", async () => {
  const root = await openBakery();
  const pack = "factory/plugins/packs/house";
  mkdirSync(path.join(root, pack, "skills/house-rules"), { recursive: true });
  writeFileSync(path.join(root, pack, "plugin.yml"), "contract: 1\nkind: pack\nname: house\ntitle: House\nhelp: ours\nown: true\n");
  writeFileSync(path.join(root, pack, "skills/house-rules/SKILL.md"), "---\nname: house-rules\ndescription: Ours\n---\n\nText\n");
  await syncAll(root);
  assert.ok(isThere(root, `${pack}/plugin.yml`));
});

test("a product from before the shelf packs its spare parts itself", async () => {
  const root = await openBakery();
  rmSync(path.join(root, SHELF));
  cpSync(path.join(source, "templates/api-go"), path.join(root, "templates/api-go"), { recursive: true });
  cpSync(path.join(source, "factory/plugins/agents/cursor"), path.join(root, "factory/plugins/agents/cursor"), { recursive: true });
  await syncAll(root);
  assert.ok(isThere(root, SHELF));
  assert.ok(!isThere(root, "templates"));
  assert.ok(!isThere(root, "factory/plugins/agents/cursor"));
});

const everything = entriesIn(source, ["doc", "factory/skills", "factory/roles", "AGENTS.md"]);

const namesOf = (kind, prefix) => readPlugins(kind).map(({ id }) => `${prefix}.${id}`);
const STACKS = Object.keys(load(readFileSync(path.join(source, "factory/stacks.yml"), "utf8"))).map((name) => `stack.${name}`);
const NAMES = new Set([...Object.keys(KINDS).flatMap((kind) => namesOf(kind, kind)), ...STACKS, "scaffold"]);

test("every condition in a document names something that exists", () => {
  const unknown = Object.entries(everything).flatMap(([file, { text }]) => (isWritten(file) ? conditionsIn(text).filter((name) => !NAMES.has(name)).map((name) => `${file}: ${name}`) : []));
  assert.deepEqual(unknown, []);
});

const PRODUCTS = [
  chosenIn(BAKERY),
  ...["agent.cursor", "agent.codex", "agent.gemini"].map((agent) => new Set([agent, "host.github", "registry.ghcr", "stack.react", "stack.kotlin"])),
  new Set(["agent.claude", "host.gitlab", "registry.gitlab", "stack.python", "target.kubernetes", "model.ollama"]),
  new Set(["agent.claude", "host.github", "stack.expo", "stack.react", "stack.node", "target.railway"]),
  new Set(["agent.gemini", "host.github", "stack.ai", "stack.requests", "target.coolify", "connector.jira"]),
  new Set(["host.github", "stack.custom"]),
];

test("whatever is chosen, every link leads somewhere and no mark is left", () => {
  for (const chosen of PRODUCTS) {
    const root = mkdtempSync(path.join(tmpdir(), "doc-"));
    after(() => rmSync(root, { recursive: true, force: true }));
    const documents = Object.entries(viewOf(everything, chosen)).filter(([file]) => file.startsWith("doc/"));
    for (const [file, { text }] of documents) {
      mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      writeFileSync(path.join(root, file), text ?? "");
    }
    const names = documents.map(([file]) => file.slice("doc/".length)).filter((file) => file.endsWith(".md") && (isRead(file) || file === "README.md"));
    assert.deepEqual(names.flatMap((file) => brokenLinksIn(path.join(root, "doc"), file).map((link) => `${file}: ${link}`)), [], [...chosen].join());
    assert.deepEqual(documents.filter(([, { text }]) => /<!-- (\/?only|line)| line: \w+\./.test(text ?? "")).map(([file]) => file), []);
  }
});
