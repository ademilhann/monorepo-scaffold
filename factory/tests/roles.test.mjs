import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { expandConfig, problemsOf, readStacks } from "../lib/config.mjs";
import { isRoleOn, roleModelOf, sessionOfRole } from "../lib/jobs.mjs";
import { load } from "../vendor/js-yaml.mjs";

const fixture = load(readFileSync(path.join(import.meta.dirname, "fixture.yml"), "utf8"));
const stacks = readStacks(path.resolve(import.meta.dirname, "../.."));
const { steps: chosen, ...ci } = fixture.ci;
const withAgents = (agents) => expandConfig({ ...fixture, ci, agents: load(agents) }, stacks);
const problems = (rest) => problemsOf({ ...fixture, agents: { tools: ["claude", "codex"], ci_runner: "claude", ...load(rest) } }, stacks).join("\n");

test("an agent of the team is turned on and off by name, and its step goes with it", () => {
  const { agents, steps } = withAgents("{ tools: [claude], ci_runner: claude, roles: { architect: { enabled: false }, reviewer: { enabled: false }, sf-api-reviewer: { enabled: true }, security: { enabled: false } } }");
  assert.deepEqual(["architect", "analyst", "sf-api-reviewer", "sf-ui-reviewer", "security"].map((role) => isRoleOn(agents, role)), [false, true, true, false, false]);
  assert.equal(steps.some(({ name }) => name === "security_review"), false);
  assert.equal(withAgents("{ tools: [claude], ci_runner: claude }").steps.some(({ name }) => name === "security_review"), true);
});

test("an agent of the team may work with another tool, also in CI", () => {
  const config = withAgents("{ tools: [claude, codex], ci_runner: claude, roles: { security: { tool: codex, model: deep } } }");
  const { tool, model, secret } = config.agents.jobs.security_review;
  assert.deepEqual([tool, model, secret.name], ["codex", "deep", "OPENAI_API_KEY"]);
  assert.equal(config.agents.role_jobs.security.tool, "codex");
  assert.deepEqual(sessionOfRole(config, "security", "claude"), { tool: "codex", model: "deep" });
  assert.equal(sessionOfRole(config, "security", "codex"), undefined);
  assert.equal(roleModelOf(config, "codex", "security"), "deep");
  assert.equal(sessionOfRole(config, "analyst", "claude"), undefined);
});

test("a wrong choice for an agent of the team is explained", () => {
  assert.match(problems("roles: { secruity: { enabled: false } }"), /agents\.roles: "secruity" is not one of analyst, .*security.*sf-api-reviewer/);
  assert.match(problems("roles: { security: { enabled: maybe } }"), /agents\.roles\.security\.enabled must be true or false/);
  assert.match(problems("roles: { security: { tool: gemini } }"), /agents\.roles\.security\.tool must be one of agents\.tools/);
  assert.match(problems("roles: { security: { model: deep } }"), /agents\.roles\.security\.tool is missing/);
  assert.match(problems("roles: { security: { tool: codex, server: lab } }"), /agents\.roles\.security\.server: there is no "lab"/);
});
