import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { envKey, expandConfig, packageOf, problemsOf, readStacks } from "../lib/config.mjs";
import { hostSecrets } from "../lib/secrets.mjs";

const stacks = readStacks(path.resolve(import.meta.dirname, "../.."));

const raw = (over = {}) => ({
  product: { name: "acme", package: "com.acme" },
  repository: { owner: "octo", name: "shop" },
  targets: { cluster: { provider: "kubernetes", auth: "digitalocean", cluster: "one" } },
  ci: { flows: {}, pull_requests: {}, branches: { agent_prefixes: ["claude/"] } },
  projects: [
    {
      name: "acme-ui",
      path: "code/acme/acme-ui",
      stack: "react",
      target: "cluster",
      apps: [{ key: "admin" }, { key: "web", url: "https://shop.example/" }],
    },
    { name: "acme-api", path: "code/acme/acme-api", stack: "go", target: "cluster" },
    { name: "acme-app", path: "code/acme/acme-app", stack: "expo", shares_with: "acme-ui" },
  ],
  ...over,
});

const unitNamed = (config, name) => config.units.find((unit) => unit.name === name);

test("an api is released before the frontends that call it", () => {
  assert.deepEqual(
    expandConfig(raw(), stacks).units.map((unit) => unit.name),
    ["acme-api", "acme-ui-admin", "acme-ui-web", "acme-app"],
  );
});

test("every app of a ui project is a unit with its own version and build argument", () => {
  const web = unitNamed(expandConfig(raw(), stacks), "acme-ui-web");
  assert.equal(web.version.key, "webVersion");
  assert.deepEqual(web.build_args, { APP_TYPE: "web" });
  assert.equal(web.url, "https://shop.example");
  assert.equal(web.image, "ghcr.io/octo/shop/acme-ui-web");
});

test("the files of one app do not release its sibling", () => {
  assert.ok(unitNamed(expandConfig(raw(), stacks), "acme-ui-web").exclude.includes("code/acme/acme-ui/src/ui/admin/*"));
});

test("a mobile app is released when the shared kernel changes, but not for its web parts", () => {
  const app = unitNamed(expandConfig(raw(), stacks), "acme-app");
  assert.ok(app.include.includes("code/acme/acme-ui/src/common/*"));
  assert.ok(app.exclude.includes("code/acme/acme-ui/src/common/ui/react/*"));
});

test("the owner approves releases when nobody else is named", () => {
  assert.deepEqual(expandConfig(raw(), stacks).repository.approvers, ["octo"]);
  const named = raw({ repository: { owner: "octo", name: "shop", approvers: ["ada"] } });
  assert.deepEqual(expandConfig(named, stacks).repository.approvers, ["ada"]);
});

test("a module name becomes the last part of its package", () => {
  assert.equal(packageOf({ name: "acme", package: "com.acme" }, "acme-order-api"), "com.acme.order_api");
  assert.equal(envKey("acme-ui-web"), "ACME_UI_WEB");
});

test("a valid configuration has no problems", () => {
  assert.deepEqual(problemsOf(raw(), stacks), []);
});

test("every mistake is reported at once", () => {
  const broken = raw({ product: { name: "Acme", package: "acme" } });
  broken.projects[1] = { ...broken.projects[1], stack: "cobol", target: "mars" };
  assert.equal(problemsOf(broken, stacks).length, 4);
});

test("a project may not leave the repository", () => {
  const escaping = raw();
  escaping.projects[1].path = "../elsewhere";
  assert.match(problemsOf(escaping, stacks)[0], /stay in the repository/);
});

test("only the secrets the configuration uses are asked for", () => {
  const names = hostSecrets(expandConfig(raw({ agents: { tools: ["codex"], ci_runner: "codex" } }), stacks)).map(
    (secret) => secret.name,
  );
  assert.ok(names.includes("OPENAI_API_KEY"));
  assert.ok(names.includes("DIGITALOCEAN_ACCESS_TOKEN"));
  assert.ok(names.includes("EXPO_TOKEN"));
  assert.ok(!names.includes("RAILWAY_TOKEN"));
  assert.ok(!names.includes("REGISTRY_PASSWORD"));
});

test("conversations are kept for a whole number of days", () => {
  const problem = "agents.history_days must be a whole number of days, 1 or more";
  const complains = (days) => problemsOf(raw({ agents: { tools: [], ci_runner: "none", history_days: days } }), stacks).includes(problem);
  assert.deepEqual([0, -1, 1.5, "180"].map(complains), [true, true, true, true]);
  assert.equal(complains(365), false);
});

test("a limit for the month needs the records it is counted from", () => {
  const agents = { tools: ["claude"], ci_runner: "claude", monthly_usd: 20 };
  const complaint = "agents.monthly_usd needs ci.agent.records, which knows what was spent";
  assert.ok(problemsOf(raw({ agents }), stacks).includes(complaint));
  assert.ok(!problemsOf(raw({ agents, ci: { ...raw().ci, agent: { records: true } } }), stacks).includes(complaint));
});

test("a job without a tool or server of its own shares the default ones", () => {
  const agents = {
    tools: ["claude", "gemini"],
    ci_runner: "claude",
    servers: { lab: { provider: "ollama", address: "https://models.example" } },
    jobs: { default: { server: "lab", model: "big", max_usd: 5 }, repair: { model: "bigger" }, digest: { tool: "gemini" }, explain: { tool: "claude" } },
  };
  const { jobs } = expandConfig(raw({ agents }), stacks).agents;
  const choiceOf = ({ tool, server, model, max_usd: limit }) => [tool, server, model, limit];
  assert.deepEqual(choiceOf(jobs.implement), ["claude", "lab", "big", ""]);
  assert.deepEqual(choiceOf(jobs.repair), ["claude", "lab", "bigger", ""]);
  assert.deepEqual(choiceOf(jobs.digest), ["gemini", "", "flash", ""]);
  assert.deepEqual(choiceOf(jobs.explain), ["claude", "", "claude-opus-5-6", 5]);
});
