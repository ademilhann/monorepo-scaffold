import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { withPath } from "../lib/yaml-edit.mjs";
import { load } from "../vendor/js-yaml.mjs";

const factoryFile = readFileSync(path.join(import.meta.dirname, "../../factory.yml"), "utf8");
const linesOf = (text) => text.split("\n");
const changedLines = (text) => linesOf(text).filter((line) => !linesOf(factoryFile).includes(line));

test("a value several levels down changes one line", () => {
  const text = withPath(factoryFile, ["ci", "repair", "max_attempts"], 4);
  assert.equal(load(text).ci.repair.max_attempts, 4);
  assert.deepEqual(changedLines(text), ["    max_attempts: 4"]);
});

test("a value inside a map in one line changes that line", () => {
  const text = withPath(factoryFile, ["agents", "roles", "security", "tool"], "codex");
  assert.deepEqual(changedLines(text), ["    security: { enabled: true, tool: codex }"]);
  assert.deepEqual(load(withPath(text, ["agents", "roles", "security", "tool"], undefined)), load(factoryFile));
});

test("a map that is empty or missing is filled in", () => {
  const text = withPath(factoryFile, ["agents", "connectors", "jira", "session"], "read");
  assert.deepEqual(load(text).agents.connectors, { jira: { session: "read" } });
  assert.deepEqual(load(withPath("a:\n  b: 1\n", ["a", "c", "d"], 2)), { a: { b: 1, c: { d: 2 } } });
});

test("a list keeps the comments of the items that stay", () => {
  const steps = load(factoryFile).ci.steps;
  const text = withPath(factoryFile, ["ci", "steps"], steps.filter((step) => step !== "digest"));
  assert.doesNotMatch(text, /- digest|short, agent-written summary/);
  assert.match(text, /# Refuses a `fix` commit/);
  assert.deepEqual(load(withPath(text, ["ci", "steps"], [...load(text).ci.steps, "digest"])).ci.steps, [...steps.filter((step) => step !== "digest"), "digest"]);
  assert.deepEqual(load(withPath(text, ["ci", "steps"], [])).ci.steps, []);
});

test("a remark behind a value stays, and a # inside a text is no remark", () => {
  assert.equal(withPath("a: 1 # why\nb: 2\n", ["a"], 3), "a: 3 # why\nb: 2\n");
  assert.equal(withPath('a: "x # y"\nb: 2\n', ["a"], "z"), "a: z\nb: 2\n");
});

test("a map written over several lines is replaced as a whole", () => {
  assert.equal(withPath("a: {\n  b: 1 }\n", ["a", "b"], 2), "a: { b: 2 }\n");
  assert.deepEqual(load(withPath("agents:\n  connectors:\n    jira:\n      session: read\n  tools: [claude]\n", ["agents", "connectors"], {})), { agents: { connectors: {}, tools: ["claude"] } });
});

test("a shape nobody can edit safely is refused", () => {
  assert.throws(() => withPath("text: |\n  a: 1\na: &x 2\nb: *x\n", ["a"], 3), /yourself/);
});
