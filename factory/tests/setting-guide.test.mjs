import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { expandConfig, readStacks } from "../lib/config.mjs";
import { GUIDE, guideTo, nearestGuide, possibleOf, usualOf } from "../lib/setting-guide.mjs";
import { fieldsOf, settingsOf } from "../lib/settings.mjs";
import { valueAt } from "../lib/yaml-edit.mjs";
import { lineOf, placeAt } from "../lib/yaml-place.mjs";
import { load } from "../vendor/js-yaml.mjs";
import { untouched } from "./shop.mjs";

const factory = path.resolve(import.meta.dirname, "..");
const { projects, targets } = load(readFileSync(path.join(import.meta.dirname, "fixture.yml"), "utf8"));
const everyStack = ["kotlin", "requests"].map((stack) => ({ name: `sf-${stack}`, stack, path: `code/${stack}`, target: "none", url: "" }));
const fixture = { ...load(untouched), targets, projects: [...projects, ...everyStack] };
const groupsFor = (raw) => settingsOf(raw, expandConfig(raw, readStacks(path.dirname(factory))));
const isMap = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

const leavesOf = (value, place = "") => {
  if (guideTo(place) && !["", "ci"].includes(place)) return [];
  if (!isMap(value) || Object.keys(value).length === 0) return [place];
  return Object.entries(value).flatMap(([key, inner]) => leavesOf(inner, place ? `${place}.${key}` : key));
};

test("every setting of factory.yml is explained", () => {
  for (const raw of [load(untouched), fixture]) assert.deepEqual(leavesOf(raw), []);
});

test("every explanation says what is possible, and its usual value is the one of a new product", () => {
  const raw = load(untouched);
  for (const [place, guide] of Object.entries(GUIDE)) {
    assert.ok(guide.title && guide.about, place);
    if (guide.usual === undefined || place.includes("*")) continue;
    const known = valueAt(raw, place.split("."));
    if (known !== undefined) assert.deepEqual(known, guide.usual, place);
  }
});

test("every key under ci has a form, or says where it is changed", () => {
  const shown = new Set(fieldsOf(groupsFor(fixture)).map(({ path: place }) => place));
  const explained = Object.keys(GUIDE).filter((place) => place.startsWith("ci.") && !place.includes("*"));
  assert.deepEqual(explained.filter((place) => !shown.has(place)), []);
});

test("every form says what the setting is and what it may be", () => {
  for (const { id, kind, label, help, possible } of fieldsOf(groupsFor(fixture))) assert.ok(kind && label && help && possible, id);
});

test("what is not in use is not offered", () => {
  const raw = { ...load(untouched), projects: [{ name: "sf-api", stack: "node", path: "code/api", target: "none", url: "" }], repository: { ...load(untouched).repository, host: "gitlab" } };
  const said = JSON.stringify(groupsFor(raw).map(({ fields, ...group }) => ({ ...group, fields: fields.filter(({ id }) => id !== "agents.tools") })));
  for (const word of ["ci.mobile", "dependabot.", "toolchains.java", "toolchains.python", "request_paths", "Codex", "Cursor", "Gemini"]) assert.ok(!said.includes(word), word);
});

test("the place of a line in the text leads to its explanation", () => {
  const lines = untouched.split("\n");
  const at = (text) => placeAt(untouched, lines.findIndex((line) => line.includes(text)));
  assert.equal(at("max_attempts: 2"), "ci.repair.max_attempts");
  assert.equal(at("- commit_lint"), "ci.steps");
  assert.equal(at("# Logins whose Approve"), "repository.approvers");
  assert.equal(at("security: { enabled: true }"), "agents.roles.security");
  assert.equal(nearestGuide("agents.roles.security").path, "agents.roles.security");
  assert.equal(at("reason: keystore"), "ci.security.protected_files.reason");
  assert.equal(nearestGuide("ci.security.protected_files.reason").title, "A file no agent may edit");
  assert.equal(lines[lineOf(untouched, "ci.watch.attempts")].trim(), "attempts: 6");
});

test("possible and usual values are said in plain words", () => {
  assert.equal(possibleOf(guideTo("ci.repair.max_attempts")), "a whole number, 0 to 10, in attempts");
  assert.equal(possibleOf(guideTo("ci.retro.enabled")), "on or off");
  assert.equal(usualOf(guideTo("ci.retro.enabled")), "on");
});
