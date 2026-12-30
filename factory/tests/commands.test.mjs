import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { commandsOf, ELSEWHERE, runCommand } from "../lib/commands.mjs";
import { loadConfig } from "../lib/config.mjs";
import { openShop } from "./shop.mjs";

const config = loadConfig(openShop());
const makeFiles = path.resolve(import.meta.dirname, "../../make");
const commands = commandsOf(config);

const answering = (...answers) => {
  const asked = [];
  const next = async (question, options, chosen) => (asked.push(question), answers.length > 0 ? answers.shift() : chosen);
  return { asked, ask: (question, { fallback, check }) => next(question, undefined, fallback).then((text) => (assert.equal(check(text), ""), text)), chooseOne: next, confirm: (question, fallback) => next(question, undefined, fallback) };
};

const ranWith = async (id, ...answers) => {
  const ran = [];
  const prompt = answering(...answers);
  const outcome = await runCommand(id, { root: "/", prompt, config, make: async (root, args) => (ran.push(args), true), send: async () => "sent" });
  return { ran, outcome, asked: prompt.asked };
};

test("every command of make help can be started in the panel, or has its own place there", () => {
  const known = new Set([...commands.map(({ id }) => id), ...Object.keys(ELSEWHERE)]);
  const listed = readdirSync(makeFiles)
    .filter((file) => file !== "projects.mk")
    .flatMap((file) => [...readFileSync(path.join(makeFiles, file), "utf8").matchAll(/^([\w-]+):.*?## /gm)].map(([, target]) => target));
  assert.ok(listed.length > 20);
  assert.deepEqual(listed.filter((target) => !known.has(target)), []);
});

test("every command says what it does", () => {
  for (const { id, group, title, about } of commands) assert.ok(group && title && about, id);
});

test("answers become the values of the command", async () => {
  assert.deepEqual((await ranWith("dev", "")).ran, [["dev"]]);
  assert.deepEqual((await ranWith("dev", "shop-api")).ran, [["dev-shop-api"]]);
  assert.deepEqual((await ranWith("env-check", "deploy")).ran, [["env-check", "ENV_FILE=deploy"]]);
  assert.deepEqual((await ranWith("skill-pack", "https://github.com/a/b")).ran, [["skill-pack", "FROM=https://github.com/a/b", "SKILLS=skills"]]);
});

test("a release by hand starts only after a clear yes", async () => {
  const refused = await ranWith("deploy", "shop-api", "patch");
  assert.deepEqual(refused.ran, []);
  assert.equal(refused.outcome.text, "Nothing was changed.");
  assert.deepEqual((await ranWith("deploy", "shop-api", "minor", true)).ran, [["deploy", "UNIT=shop-api", "BUMP=minor", "YES=1"]]);
});

test("what a shell would run is not taken as an answer", async () => {
  for (const text of ["$(shell id)", "a`id`", 'a" ; id "', "a b"]) await assert.rejects(ranWith("skill-pack", text));
});

test("sending goes through the steps of the set-up", async () => {
  assert.equal((await ranWith("send")).outcome, "sent");
});
