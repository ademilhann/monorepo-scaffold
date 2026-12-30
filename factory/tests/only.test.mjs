import assert from "node:assert/strict";
import { test } from "node:test";
import { conditionsIn, onlyFor } from "../lib/only.mjs";

const chosen = new Set(["agent.claude", "host.github"]);

test("a block stays when its choice was made, and its marks never do", () => {
  const text = "a\n\n<!-- only: agent.claude -->\nb\n<!-- /only -->\n\n<!-- only: agent.cursor -->\nc\n<!-- /only -->\n\nd\n";
  assert.equal(onlyFor(text, chosen), "a\n\nb\n\nd\n");
});

test("a part of a line and a whole line can be marked", () => {
  assert.equal(onlyFor("On <!-- only: host.github -->GitHub<!-- /only --><!-- only: host.gitlab -->GitLab<!-- /only -->.", chosen), "On GitHub.");
  assert.equal(onlyFor("| a | 1 | <!-- line: agent.claude -->\n| b | 2 | <!-- line: agent.cursor -->\n", chosen), "| a | 1 |\n");
  assert.equal(onlyFor("  a: 1 # line: agent.claude\n  b: 2 # line: agent.cursor\n", chosen), "  a: 1\n");
});

test("a condition can ask for one of several, for all of them and for an absence", () => {
  const isKept = (condition) => onlyFor(`<!-- only: ${condition} -->x<!-- /only -->`, chosen) === "x";
  assert.ok(isKept("agent.cursor, agent.claude"));
  assert.ok(isKept("agent.claude and host.github"));
  assert.ok(isKept("not agent.cursor"));
  assert.ok(!isKept("agent.claude and agent.cursor"));
  assert.ok(!isKept("not agent.claude"));
});

test("the names in every condition can be listed", () => {
  assert.deepEqual(conditionsIn("<!-- only: agent.claude and not host.gitlab, target.none -->x<!-- /only -->"), ["agent.claude", "host.gitlab", "target.none"]);
});
