import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { expandConfig, readStacks } from "../lib/config.mjs";
import { manifestFiles } from "../lib/manifests.mjs";
import { requestRules, requestRulesFiles } from "../lib/request-rules.mjs";
import { load } from "../vendor/js-yaml.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const fixture = load(readFileSync(path.join(import.meta.dirname, "fixture.yml"), "utf8"));
const portal = { name: "ms-requests", stack: "requests", path: "code/ms/ms-requests", target: "cluster" };
const config = expandConfig({ ...fixture, projects: [...fixture.projects, portal] }, readStacks(root));
const { repository, rules } = requestRules(config);

test("a request reaches the open folders of every project but the portal itself", () => {
  assert.ok(rules.openPaths.some((pattern) => pattern.startsWith("code/ms/ms-ui/")));
  assert.ok(rules.openPaths.some((pattern) => pattern.startsWith("code/ms/ms-api/")));
  assert.equal(rules.openPaths.some((pattern) => pattern.startsWith("code/ms/ms-requests/")), false);
  assert.deepEqual(rules.closedPaths, config.ci.risk.gates);
});

test("a scope exists for every project and app, and tells whether it has a screen", () => {
  const screens = Object.fromEntries(rules.scopes.map(({ name, hasScreen }) => [name, hasScreen]));
  assert.equal(screens["ms-api"], false);
  assert.equal(screens["ms-ui"], true);
  assert.equal(screens["ms-ui-admin"], true);
  assert.equal(screens["ms-mobile"], true);
  assert.equal(screens.all, true);
  assert.equal("ms-requests" in screens, false);
});

test("the portal learns the repository and the words of the release gate", () => {
  assert.equal(repository.branch, config.repository.default_branch);
  assert.deepEqual(repository.approvers, config.repository.approvers);
  assert.equal(rules.branchPrefix, config.ci.branches.request_prefix);
  assert.equal(rules.manualStepsHeading, config.ci.release.manual_steps_heading);
});

test("only the portal gets a file with the rules", () => {
  assert.deepEqual(requestRulesFiles(config).map(([file]) => file), ["code/ms/ms-requests/internal/rules/rules.json"]);
});

test("the portal never runs twice on Kubernetes", () => {
  const deployments = Object.entries(manifestFiles(config)).filter(([file]) => file.endsWith("deployment.yml"));
  const recreated = deployments.filter(([, text]) => text.includes("type: Recreate")).map(([file]) => file);
  assert.equal(recreated.length, 1);
  assert.match(recreated[0], /ms-requests/);
});
