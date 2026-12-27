import assert from "node:assert/strict";
import { test } from "node:test";
import { problemsOfMessage } from "../lib/commit-lint.mjs";

const config = {
  projects: [{ name: "ms-api" }],
  units: [{ name: "ms-ui-web" }],
  ci: { commits: { types: ["feat", "fix"], extra_scopes: ["root"], max_subject_length: 72 } },
};

const problems = (message) => problemsOfMessage(message, config);

test("a conventional message passes", () => {
  assert.deepEqual(problems("feat(ms-api): add product search\n\nBREAKING CHANGE: the old path is gone"), []);
  assert.deepEqual(problems("fix: keep the page on filter change"), []);
  assert.deepEqual(problems("fix(ms-ui-web): API calls retry"), []);
});

test("the scope is a project, a released unit or an extra scope", () => {
  assert.deepEqual(problems("feat(root): add a target"), []);
  assert.match(problems("feat(other): add a target")[0], /scope "other"/);
});

test("each rule is reported", () => {
  assert.match(problems("add search")[0], /must look like/);
  assert.match(problems("wip: add search")[0], /type "wip"/);
  assert.match(problems("feat: Add search")[0], /lower case/);
  assert.match(problems("feat: add search.")[0], /full stop/);
  assert.match(problems(`feat: ${"a".repeat(80)}`)[0], /86 characters/);
  assert.match(problems("feat: add search\nmore")[0], /empty line/);
});

test("messages git writes and comment lines are left alone", () => {
  assert.deepEqual(problems("Merge branch 'main'"), []);
  assert.deepEqual(problems('Revert "feat: add search"'), []);
  assert.deepEqual(problems("# comment\nfeat: add search"), []);
});
