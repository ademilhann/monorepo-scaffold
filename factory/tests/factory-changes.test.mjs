import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { loadConfig, readRaw } from "../lib/config.mjs";
import { Outdated, previewOf, readFactory, saveFactory } from "../lib/factory-changes.mjs";
import { lineChanges } from "../lib/line-changes.mjs";
import { driftOf } from "../lib/render.mjs";
import { fieldsOf } from "../lib/settings.mjs";
import { openShop } from "./shop.mjs";
import { load } from "../vendor/js-yaml.mjs";

const shop = openShop();
const textIn = (root) => readFileSync(path.join(root, "factory.yml"), "utf8");
const problemsWith = async (changes) => (await previewOf(shop, { changes })).problems.join("\n");

test("every setting shows a value that its own check accepts, and saving it again changes nothing", async () => {
  const fields = fieldsOf(readFactory(shop).groups);
  assert.ok(fields.length > 60);
  assert.equal(new Set(fields.map(({ id }) => id)).size, fields.length);
  const { problems, text } = await previewOf(shop, { changes: Object.fromEntries(fields.map(({ id, value }) => [id, value])) });
  assert.deepEqual(problems, []);
  assert.deepEqual(load(text).ci, readRaw(shop).ci);
});

test("a preview names the lines and the files and writes nothing", async () => {
  const before = textIn(shop);
  const { lines, files } = await previewOf(shop, { changes: { "agents.history_days": 30 } });
  assert.deepEqual(lines.map(({ sign, text }) => sign + text), ["-  history_days: 180", "+  history_days: 30"]);
  assert.deepEqual(files, [{ kind: "change", file: ".claude/settings.json" }]);
  assert.equal(textIn(shop), before);
});

test("saved settings reach factory.yml and every generated file", async () => {
  const root = openShop();
  await saveFactory(root, {
    changes: { "agents.roles.security.tool": "codex", "agents.connectors.jira.session": "read", "ci.repair.max_attempts": 3, "unit.shop-api.url": "https://new.shop.example", "unit.shop-ui-back-office.target": "none" },
  });
  const { agents, ci, projects } = readRaw(root);
  assert.equal(agents.roles.security.tool, "codex");
  assert.deepEqual(agents.connectors, { jira: { session: "read" } });
  assert.equal(ci.repair.max_attempts, 3);
  assert.equal(projects.find(({ name }) => name === "shop-api").url, "https://new.shop.example");
  assert.equal(projects.find(({ name }) => name === "shop-ui").apps[1].target, "none");
  assert.deepEqual(driftOf(root, loadConfig(root)), []);
  await saveFactory(root, { changes: { "agents.connectors.jira.session": "" } });
  assert.deepEqual(readRaw(root).agents.connectors, {});
});

test("a value that does not fit is refused by the field, and what does not fit together by the factory", async () => {
  assert.match(await problemsWith({ "agents.history_days": 0 }), /Keep conversations for: A whole number, 1 or more/);
  assert.match(await problemsWith({ "agents.ci_runner": "somebody" }), /Choose one of the list/);
  assert.match(await problemsWith({ "agents.nothing": 1 }), /There is no such setting/);
  assert.match(await problemsWith({ "agents.tools": ["codex"] }), /ci_runner must be one of agents\.tools/);
  assert.match(await problemsWith({ "agents.roles.security.model": "x" }), /agents\.roles\.security\.tool is missing/);
});

test("the whole text is checked the same way", async () => {
  assert.match((await previewOf(shop, { text: "product: [" })).problems[0], /unexpected end|flow/i);
  assert.match((await previewOf(shop, { text: "" })).problems[0], /empty/);
  const before = textIn(shop);
  await assert.rejects(() => saveFactory(shop, { text: before.replace("name: shop\n", "name: Shop\n") }), /product\.name/);
  assert.equal(textIn(shop), before);
});

test("nobody overwrites what was changed somewhere else", async () => {
  const root = openShop();
  const { version } = readFactory(root);
  writeFileSync(path.join(root, "factory.yml"), `${textIn(root)}# by hand\n`);
  await assert.rejects(() => saveFactory(root, { version, changes: { "agents.history_days": 30 } }), Outdated);
  assert.match(textIn(root), /by hand/);
});

test("a broken file shows its problems, and an empty repository refuses settings", async () => {
  const root = openShop();
  writeFileSync(path.join(root, "factory.yml"), "agents: {");
  const { problems, groups, text } = readFactory(root);
  assert.equal(problems.length, 1);
  assert.deepEqual([groups, text], [[], "agents: {"]);
  await assert.rejects(() => saveFactory(openShop({ isCreated: false }), { changes: {} }), /Nothing is created yet/);
});

test("the lines that differ are found", () => {
  assert.deepEqual(lineChanges("a\nb\nc", "a\nx\nc\nd"), [
    { sign: "-", line: 2, text: "b" },
    { sign: "+", line: 2, text: "x" },
    { sign: "+", line: 4, text: "d" },
  ]);
  assert.deepEqual(lineChanges("a", "a"), []);
});
