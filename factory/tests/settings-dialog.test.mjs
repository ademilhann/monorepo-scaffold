import assert from "node:assert/strict";
import { PassThrough, Writable } from "node:stream";
import { test } from "node:test";
import { readRaw } from "../lib/config.mjs";
import { openPrompt } from "../lib/prompt.mjs";
import { changeSettings } from "../lib/settings-dialog.mjs";
import { openShop } from "./shop.mjs";

const root = openShop();

const talk = async (...typed) => {
  const input = new PassThrough();
  input.end(`${typed.join("\n")}\n`);
  const said = [];
  const output = new Writable({ write: (chunk, encoding, done) => done(null, said.push(String(chunk))) });
  await changeSettings(root, openPrompt(input, output));
  return said.join("");
};

test("the terminal changes the same settings, after showing the lines", async () => {
  const said = await talk("1", "2", "Sells better things", "y", "5", "11");
  assert.match(said, /- {3}description: "Sells things"/);
  assert.equal(readRaw(root).product.description, "Sells better things");
});

test("a dash empties a value, and no leaves everything as it was", async () => {
  await talk("1", "2", "-", "y", "5", "11");
  assert.equal(readRaw(root).product.description, "");
  await talk("1", "2", "Again", "n", "5", "11");
  assert.equal(readRaw(root).product.description, "");
});

test("what does not fit together is said and not saved", async () => {
  const said = await talk("3", "1", "2", "10", "11");
  assert.match(said, /This does not work:[\s\S]*ci_runner must be one of agents\.tools/);
  assert.deepEqual(readRaw(root).agents.tools, ["claude", "codex", "cursor"]);
});
