import assert from "node:assert/strict";
import { PassThrough, Writable } from "node:stream";
import { test } from "node:test";
import { openPrompt, remembering } from "../lib/prompt.mjs";

const conversation = (typed) => {
  const input = new PassThrough();
  input.end(typed);
  const said = [];
  const output = new Writable({ write: (chunk, encoding, done) => done(null, said.push(String(chunk))) });
  return { prompt: openPrompt(input, output), text: () => said.join("") };
};

test("a question explains itself and asks again after a wrong answer", async () => {
  const { prompt, text } = conversation("No!\nshop\n");
  const answer = await prompt.ask("Name", { help: "The short name.", check: (name) => (/^[a-z]+$/.test(name) ? "" : "Letters only.") });
  assert.equal(answer, "shop");
  assert.match(text(), /The short name\.[\s\S]*Letters only\./);
});

test("choices are numbers when there is no terminal", async () => {
  const options = [{ value: "a", label: "A" }, { value: "b", label: "B" }];
  const { prompt } = conversation("2\n1,2\n\ny\n");
  assert.equal(await prompt.chooseOne("One", options, "a"), "b");
  assert.deepEqual(await prompt.chooseMany("Many", options), ["a", "b"]);
  assert.deepEqual(await prompt.chooseMany("None", options), []);
  assert.equal(await prompt.confirm("Sure?", false), true);
});

test("an interrupted section goes on at the first question without an answer", async () => {
  const known = {};
  const save = (key, value) => Object.assign(known, { [key]: value });
  const first = remembering(conversation("shop\n").prompt, { known, save, replay: true });
  first.section("Product");
  await first.ask("Name");
  await assert.rejects(first.ask("Title"));

  const { prompt, text } = conversation("Corner Shop\n");
  const again = remembering(prompt, { known, save, replay: true });
  again.section("Product");
  assert.equal(await again.ask("Name"), "shop");
  assert.equal(await again.ask("Title"), "Corner Shop");
  assert.match(text(), /✓ Name {2}shop/);
});

test("a finished section offers the earlier answers as defaults", async () => {
  const { prompt } = conversation("\nnew\n");
  const again = remembering(prompt, { known: { "Product: Name": "shop", "Product: Title": "Old" }, save: () => {}, replay: false });
  again.section("Product");
  assert.equal(await again.ask("Name"), "shop");
  assert.equal(await again.ask("Title"), "new");
});

test("secrets are never remembered", async () => {
  const known = {};
  const prompt = remembering(conversation("token\n").prompt, { known, save: (key, value) => Object.assign(known, { [key]: value }), replay: true });
  assert.equal(await prompt.secret("Token"), "token");
  assert.deepEqual(known, {});
});
