import assert from "node:assert/strict";
import { test } from "node:test";
import { remembering } from "../lib/prompt.mjs";
import { createRemotePrompt } from "../lib/remote-prompt.mjs";

const talkWith = (...answers) => {
  const events = [];
  return { events, prompt: createRemotePrompt({ send: (event) => events.push(event), receive: async () => ({ value: answers.shift() }) }) };
};
const COLOURS = [{ value: "a", label: "Amber: like the sun", short: "Amber" }, { value: "b", label: "Blue" }];

test("a wrong answer is asked again with the reason", async () => {
  const { events, prompt } = talkWith("No!", " shop ");
  assert.equal(await prompt.ask("Name", { check: (text) => (/^[a-z]+$/.test(text) ? "" : "Letters only.") }), "shop");
  assert.deepEqual(events.map(({ kind, problem }) => [kind, problem]), [["question", ""], ["question", "Letters only."], ["answered", undefined]]);
});

test("an answer that was never offered is refused, whoever sends it", async () => {
  const { events, prompt } = talkWith("c", "b", ["a", "c"], "a", ["b", "a"], "yes", true);
  assert.equal(await prompt.chooseOne("One", COLOURS, "a"), "b");
  assert.deepEqual(await prompt.chooseMany("Many", COLOURS), ["a", "b"]);
  assert.equal(await prompt.confirm("Sure?", false), true);
  assert.equal(events.filter(({ problem }) => problem).length, 4);
  assert.deepEqual(events.filter(({ kind }) => kind === "answered").map(({ answer }) => answer), ["Blue", "Amber, Blue", "Yes"]);
});

test("an emptied field is empty, although something was suggested", async () => {
  assert.equal(await talkWith("").prompt.ask("Address", { fallback: "https://shop.example" }), "");
});

test("a secret is never sent back", async () => {
  const { events, prompt } = talkWith("tok-123");
  assert.equal(await prompt.secret("Token"), "tok-123");
  assert.doesNotMatch(JSON.stringify(events), /tok-123/);
});

test("answers given in the terminal are not asked again", async () => {
  const { events, prompt } = talkWith();
  const again = remembering(prompt, { known: { "Product: Name": "shop" }, save: () => {}, replay: true });
  again.section("Product");
  assert.equal(await again.ask("Name"), "shop");
  assert.deepEqual(events, [{ kind: "section", text: "Product" }, { kind: "answered", question: "Name", answer: "shop" }]);
});
