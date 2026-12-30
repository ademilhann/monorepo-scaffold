import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { AGENTS, HOSTS, MODELS, PACKS, PLUGINS, pluginProblems, readPlugins, REGISTRIES, STEPS, TARGETS } from "../lib/plugins.mjs";
import { SETUPS } from "../lib/target-setups.mjs";
import { load } from "../vendor/js-yaml.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const place = mkdtempSync(path.join(tmpdir(), "plugins-"));
after(() => rmSync(place, { recursive: true }));

const DRIVER = `flyer_apply() { echo "apply $1 $2 with $FLYER_TOKEN in $(target_setting "$1" region)"; }
flyer_snapshot() { echo "flyer/$1:1"; }
flyer_restore() { echo "restore $2"; }
flyer_undo() { echo "undo $1"; }
`;
const SETUP = `export const PREPARED_BY = "services-flyer";
export const ask = async () => ({ provider: "flyer", region: "ams" });
export const steps = () => [];
export const sendValues = async () => {};
export const tokenChecks = {};
`;
const MANIFEST = `contract: 1
kind: target
name: flyer
title: Flyer
settings:
  region: { required: true }
secrets:
  - { name: FLYER_TOKEN, title: Flyer token, purpose: token of Flyer, page: "https://flyer.example/{region}", how: Copy it. }
`;
const FACTORY = `version: 1
product: { name: shop, package: com.shop }
repository: { owner: octo, name: shop, approvers: [octo] }
agents: { tools: [], ci_runner: none }
targets: { air: { provider: flyer, region: ams } }
projects: [{ name: shop-api, stack: go, path: code/shop/shop-api, target: air }]
${readFileSync(path.join(root, "factory.yml"), "utf8").replace(/^[^]*?(?=^ci:)/m, "")}`;

const writePlugin = (folder, { manifest = MANIFEST, driver = DRIVER, setup = SETUP } = {}) => {
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, "plugin.yml"), manifest);
  writeFileSync(path.join(folder, "driver.sh"), driver);
  writeFileSync(path.join(folder, "setup.mjs"), setup);
};

const problemsWith = (parts, name = "flyer") => {
  const folder = mkdtempSync(path.join(place, "one-"));
  writePlugin(path.join(folder, "targets", name), parts);
  return pluginProblems(readPlugins("target", folder));
};

test("the plugins of the factory keep the contract", () => {
  assert.deepEqual(TARGETS.map(({ name }) => name), ["coolify", "kubernetes", "railway"]);
  assert.deepEqual(REGISTRIES.map(({ name }) => name), ["custom", "digitalocean", "ghcr", "gitlab"]);
  assert.deepEqual(AGENTS.map(({ name }) => name), ["claude", "codex", "cursor", "gemini"]);
  assert.deepEqual(PACKS.map(({ name }) => name), ["chrome_devtools", "context7", "expo", "fastapi", "frontend_design", "golang", "kotlin_jpa", "postgres", "react", "react_native", "superpowers"]);
  assert.deepEqual(HOSTS.map(({ name }) => name), ["github", "gitlab"]);
  assert.deepEqual(MODELS.map(({ name }) => name), ["ollama"]);
  assert.deepEqual(STEPS.map(({ name }) => name), ["branch_name", "commit_lint", "digest", "migrations", "red_proof", "security_review", "test_guard"]);
  assert.deepEqual(pluginProblems(PLUGINS), []);
});

test("every target can be set up", () => {
  for (const { name } of TARGETS) {
    const { ask, steps, sendValues, tokenChecks, PREPARED_BY } = SETUPS[name];
    assert.deepEqual([ask, steps, sendValues].map((part) => typeof part), ["function", "function", "function"], name);
    assert.equal(typeof tokenChecks, "object", name);
    assert.equal(typeof PREPARED_BY, "string", name);
  }
});

test("a plugin that keeps the contract has no problems", () => {
  assert.deepEqual(problemsWith({}), []);
});

test("a plugin that breaks the contract is told what is wrong", () => {
  assert.match(problemsWith({ manifest: MANIFEST.replace("contract: 1", "contract: 9") }).join(), /contract 9 is not one this factory knows: 1/);
  assert.match(problemsWith({ manifest: MANIFEST.replace("kind: target", "kind: agent") }).join(), /kind must be target/);
  assert.match(problemsWith({}, "other").join(), /name must be the name of its folder/);
  assert.match(problemsWith({ manifest: MANIFEST.replace("title: Flyer\n", "") }).join(), /title is missing/);
  assert.match(problemsWith({ manifest: MANIFEST.replace("name: FLYER_TOKEN", "name: flyer-token") }).join(), /secret "flyer-token"/);
  assert.match(problemsWith({ driver: DRIVER.replace("flyer_undo", "undo_flyer") }).join(), /driver\.sh does not define flyer_undo/);
  assert.match(problemsWith({ manifest: "" }).join(), /plugin\.yml cannot be read/);
});

const product = () => {
  const shop = mkdtempSync(path.join(place, "shop-"));
  for (const folder of ["factory", "scripts"]) cpSync(path.join(root, folder), path.join(shop, folder), { recursive: true });
  writeFileSync(path.join(shop, "factory.yml"), FACTORY);
  return shop;
};

const runIn = (shop, command, args) =>
  spawnSync(command, args, { cwd: shop, encoding: "utf8", env: { PATH: process.env.PATH, HOME: process.env.HOME, FLYER_TOKEN: "secret-1" } });

const evaluate = (shop, code) => runIn(shop, "node", ["--input-type=module", "--eval", code]);

const READ = `
  import { loadConfig } from "./factory/lib/config.mjs";
  import { generatedFiles } from "./factory/lib/render.mjs";
  import { hostSecrets, sourceOf } from "./factory/lib/secrets.mjs";
  import { SETUPS } from "./factory/lib/target-setups.mjs";
  const config = loadConfig(process.cwd());
  console.log(JSON.stringify({
    served: config.units.map(({ served }) => served),
    secrets: hostSecrets(config).map(({ name }) => name),
    source: sourceOf(config, "FLYER_TOKEN"),
    workflow: generatedFiles(process.cwd(), config)[".github/workflows/deploy.yml"],
    action: generatedFiles(process.cwd(), config)[".github/actions/run-agent/action.yml"],
    check: generatedFiles(process.cwd(), config)[".github/workflows/pr-check.yml"],
    files: Object.keys(generatedFiles(process.cwd(), config)),
    setups: Object.keys(SETUPS),
  }));`;

test("one folder adds a target to the whole factory", () => {
  const shop = product();
  assert.match(runIn(shop, "node", ["factory/bin/config.mjs"]).stderr, /targets\.air\.provider must be one of coolify, kubernetes, railway/);
  writePlugin(path.join(shop, "factory/plugins/targets/flyer"));
  const { stdout, stderr } = evaluate(shop, READ);
  assert.equal(stderr, "");
  const seen = JSON.parse(stdout);
  assert.deepEqual(seen.served, [true]);
  assert.ok(seen.secrets.includes("FLYER_TOKEN"));
  assert.deepEqual(seen.source, { page: "https://flyer.example/ams", how: "Copy it." });
  assert.match(seen.workflow, /FLYER_TOKEN: \$\{\{ secrets\.FLYER_TOKEN \}\}/);
  assert.ok(seen.setups.includes("flyer"));
  const applied = runIn(shop, "bash", ["-c", ". scripts/deploy/driver.sh; driver_apply shop-api shop/api:2 2"]);
  assert.equal(applied.stdout.trim(), "apply shop-api shop/api:2 with secret-1 in ams");
});

test("one folder adds a registry", () => {
  const shop = product();
  const folder = path.join(shop, "factory/plugins/registries/quay");
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, "plugin.yml"), `contract: 1
kind: registry
name: quay
title: Quay
settings: { image_prefix: { default: "quay.io/{owner}" } }
secrets: [{ name: QUAY_TOKEN, purpose: token of Quay }]
`);
  writeFileSync(path.join(folder, "registry.sh"), 'quay_user() { echo robot; }\nquay_password() { echo "$QUAY_TOKEN"; }\n');
  writePlugin(path.join(shop, "factory/plugins/targets/flyer"));
  writeFileSync(path.join(shop, "factory.yml"), FACTORY.replace("targets:", "registry: { provider: quay }\ntargets:"));
  const seen = JSON.parse(evaluate(shop, READ).stdout);
  assert.ok(seen.secrets.includes("QUAY_TOKEN"));
  assert.match(seen.workflow, /QUAY_TOKEN: \$\{\{ secrets\.QUAY_TOKEN \}\}/);
  assert.equal(runIn(shop, "bash", ["scripts/deploy/image.sh", "name", "shop-api", "2"]).stdout.trim(), "quay.io/octo/shop-api:2");
});

const withAgents = (agents) => {
  const shop = product();
  writePlugin(path.join(shop, "factory/plugins/targets/flyer"));
  writeFileSync(path.join(shop, "factory.yml"), FACTORY.replace("agents: { tools: [], ci_runner: none }", `agents: ${agents}`));
  return shop;
};

test("one folder adds an agent", () => {
  const shop = withAgents("{ tools: [helper], ci_runner: helper }");
  const folder = path.join(shop, "factory/plugins/agents/helper");
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, "plugin.yml"), `contract: 1
kind: agent
name: helper
title: Helper
command: helper-cli
traces: { command: helper-cli, home: .helper, inside: [HELPER] }
mention: "@helper"
secrets: [{ name: HELPER_KEY, purpose: key of the helper, env: HELPER_TOKEN }]
install: [install-helper]
`);
  writeFileSync(path.join(folder, "agent.sh"), 'helper_ask() { echo asked; }\nhelper_work() { echo "$1: $(cat "$2")"; }\n');
  writeFileSync(path.join(folder, "files.mjs"), 'export const files = () => ({ ".helper/rules.md": "rules" });\n');
  const { stdout, stderr } = evaluate(shop, READ);
  assert.equal(stderr, "");
  const seen = JSON.parse(stdout);
  assert.ok(seen.secrets.includes("HELPER_KEY"));
  assert.ok(seen.files.includes(".helper/rules.md"));
  assert.match(seen.action, /way == 'helper'[^]*HELPER_TOKEN: \$\{\{ inputs\.agent-secret \}\}[^]*install-helper[^]*scripts\/agent\/work\.sh/);
  const worked = runIn(shop, "bash", ["-c", ". scripts/lib/config.sh; . scripts/agent/run.sh; echo fix | work_with_agent repair '' 5"]);
  assert.equal(worked.stdout.trim(), "repair: fix");
});

const LAB = 'servers: { lab: { provider: ollama, address: "https://models.example" } }';

test("an own model server replaces the plan of the agent", () => {
  const seen = JSON.parse(evaluate(withAgents(`{ tools: [claude], ci_runner: claude, ${LAB}, jobs: { default: { server: lab, model: qwen3-coder } } }`), READ).stdout);
  assert.ok(seen.secrets.includes("MODEL_API_KEY"));
  assert.ok(!seen.secrets.includes("CLAUDE_CODE_OAUTH_TOKEN"));
  assert.doesNotMatch(seen.action, /claude-code-action/);
  assert.match(seen.action, /way == 'claude-ollama'[^]*MODEL_API_KEY: [^]*scripts\/agent\/work\.sh/);
  assert.doesNotMatch(seen.check, /MODEL_API_KEY is not set/);
});

test("each job in CI may have a tool and a model of its own", () => {
  const shop = withAgents(`{ tools: [claude, codex, gemini], ci_runner: claude, ${LAB}, jobs: { repair: { tool: codex }, explain: { tool: claude, server: lab, model: qwen3 }, digest: { tool: gemini } } }`);
  const seen = JSON.parse(evaluate(shop, READ).stdout);
  for (const name of ["CLAUDE_CODE_OAUTH_TOKEN", "OPENAI_API_KEY", "MODEL_API_KEY", "GEMINI_API_KEY"]) assert.ok(seen.secrets.includes(name), name);
  for (const way of ["claude", "codex", "claude-ollama"]) assert.ok(seen.action.includes(`way == '${way}'`), way);
  assert.doesNotMatch(seen.action, /way == 'gemini'/);
  assert.match(seen.check, /GEMINI_API_KEY: \$\{\{ secrets\.GEMINI_API_KEY/);
  assert.doesNotMatch(seen.check, /OPENAI_API_KEY/);
});

test("a wrong choice of tools and models is reported", () => {
  const problems = (rest, tools = "[claude, codex, cursor]", runner = "claude") => runIn(withAgents(`{ tools: ${tools}, ci_runner: ${runner}, ${rest} }`), "node", ["factory/bin/config.mjs"]).stderr;
  assert.match(problems(`${LAB}, jobs: { default: { server: lab, model: b } }`, "[cursor]", "cursor"), /ollama works with claude, codex, gemini, not with cursor/);
  assert.match(problems("servers: { lab: { provider: ollama } }"), /agents\.servers\.lab\.address is missing/);
  assert.match(problems("servers: { lab: { provider: magic } }"), /agents\.servers\.lab\.provider must be one of ollama/);
  assert.match(problems("jobs: { repair: { server: lab, model: a } }"), /agents\.jobs\.repair\.server: there is no "lab"/);
  assert.match(problems(`${LAB}, jobs: { repair: { server: lab } }`), /agents\.jobs\.repair\.model is missing/);
  assert.match(problems("jobs: { repair: { tool: gemini } }"), /agents\.jobs\.repair\.tool must be one of agents\.tools/);
  assert.match(problems("jobs: { dance: { tool: codex } }"), /agents\.jobs: "dance" is not one of default, implement/);
  assert.match(problems("jobs: { repair: { tool: codex, max_usd: 2 } }"), /agents\.jobs\.repair\.max_usd: codex cannot stop at an amount; only claude/);
  assert.match(problems("jobs: { default: { max_usd: -1 } }"), /must be an amount of US dollars above 0/);
  assert.match(problems("prices: { gpt: { input: 1 } }"), /agents\.prices\.gpt needs input and output/);
  assert.match(problems("roles: { analyst: { gemini: a } }"), /agents\.roles\.analyst: "gemini" is not one of .*claude, codex, cursor/);
  assert.match(problems("model: { provider: ollama }"), /agents\.model is now a server under agents\.servers/);
});

test("the roles of the team may have models of their own", () => {
  const shop = withAgents("{ tools: [claude, codex], ci_runner: claude, roles: { analyst: { claude: small }, reviewer: { claude: strong, codex: deep } } }");
  const { stdout, stderr } = evaluate(shop, `import { loadConfig } from "./factory/lib/config.mjs";
  import { generatedFiles } from "./factory/lib/render.mjs";
  const files = generatedFiles(process.cwd(), loadConfig(process.cwd()));
  console.log(JSON.stringify(Object.fromEntries(Object.entries(files).filter(([name]) => /\\.(claude|codex)\\/agents/.test(name)).map(([name, text]) => [name, /^model\\W+([\\w-]+)/m.exec(text)?.[1] ?? ""]))));`);
  assert.equal(stderr, "");
  const models = JSON.parse(stdout);
  assert.equal(models[".claude/agents/analyst.md"], "small");
  assert.equal(models[".claude/agents/planner.md"], "claude-opus-5-6");
  assert.equal(models[".codex/agents/analyst.toml"], "");
  const reviewers = Object.entries(models).filter(([name]) => name.includes("-reviewer"));
  assert.ok(reviewers.length > 0);
  for (const [name, model] of reviewers) assert.equal(model, name.startsWith(".claude") ? "strong" : "deep", name);
});

const withSteps = (steps) => {
  const shop = product();
  writePlugin(path.join(shop, "factory/plugins/targets/flyer"));
  writeFileSync(path.join(shop, "factory.yml"), FACTORY.replace(/^ {2}steps:\n(?: {4}.*\n)+/m, steps));
  return shop;
};

const addStep = (shop, manifest = "stage: project\nblocks: false\nneeds: []\nwrites: [comment]") => {
  const folder = path.join(shop, "factory/plugins/steps/size");
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, "plugin.yml"), `contract: 1\nkind: step\nname: size\ntitle: "Size: how big it is"\n${manifest}\n`);
  writeFileSync(path.join(folder, "run.sh"), "");
};

test("one folder and one line add a step, and the line takes it out again", () => {
  const shop = withSteps("  steps: [size]\n");
  addStep(shop);
  const { check } = JSON.parse(evaluate(shop, READ).stdout);
  const { jobs } = load(check);
  const names = jobs.check.steps.map(({ name }) => name);
  assert.ok(names.includes("Size: how big it is") && names.includes("Publish: Size: how big it is"));
  assert.equal(jobs.check.steps.find(({ name }) => name === "Size: how big it is")["continue-on-error"], true);
  assert.doesNotMatch(check, /red_proof|test_guard|commit_lint|digest/);
  assert.match(check, /pr-secret-scan\.sh scan/);

  const without = JSON.parse(evaluate(withSteps("  steps: []\n"), READ).stdout).check;
  assert.doesNotMatch(without, /step\.sh/);
  assert.match(without, /pr-secret-scan\.sh scan/);
});

test("a step nobody knows and a step that asks for what does not exist are reported", () => {
  const problems = (shop) => runIn(shop, "node", ["factory/bin/config.mjs"]).stderr;
  assert.match(problems(withSteps("  steps: [size]\n")), /ci\.steps: there is no step "size"; there are branch_name/);
  const shop = withSteps("  steps: [size]\n");
  addStep(shop, "stage: midnight\nblocks: maybe\nneeds: [root]\nwrites: [code]");
  for (const part of ['stage "midnight"', 'blocks "maybe"', 'needs "root"', 'writes "code"']) assert.ok(problems(shop).includes(part), part);
});

test("a factory.yml without the list keeps the switches it had", () => {
  const shop = withSteps("");
  const file = path.join(shop, "factory.yml");
  writeFileSync(file, readFileSync(file, "utf8").replace("full_tests_on: high", "full_tests_on: high\n    red_proof: false"));
  const { check } = JSON.parse(evaluate(shop, READ).stdout);
  assert.doesNotMatch(check, /run red_proof/);
  assert.match(check, /run test_guard/);
});

test("a target is gone when its folder is", () => {
  const shop = product();
  writePlugin(path.join(shop, "factory/plugins/targets/flyer"));
  for (const name of ["coolify", "kubernetes", "railway"]) rmSync(path.join(shop, "factory/plugins/targets", name), { recursive: true });
  const { stdout, stderr } = evaluate(shop, READ);
  assert.equal(stderr, "");
  const seen = JSON.parse(stdout);
  assert.deepEqual(seen.setups, ["flyer"]);
  assert.doesNotMatch(seen.workflow, /COOLIFY|RAILWAY/);
});

test("a setting the plugin needs, or does not know the value of, is reported", () => {
  const shop = product();
  writePlugin(path.join(shop, "factory/plugins/targets/flyer"));
  writeFileSync(path.join(shop, "factory.yml"), FACTORY.replace(", region: ams", ""));
  assert.match(runIn(shop, "node", ["factory/bin/config.mjs"]).stderr, /targets\.air\.region is missing/);
  writeFileSync(path.join(shop, "factory.yml"), FACTORY.replace("provider: flyer, region: ams", "provider: kubernetes, auth: magic"));
  assert.match(runIn(shop, "node", ["factory/bin/config.mjs"]).stderr, /targets\.air\.auth must be one of digitalocean, kubeconfig/);
});

test("a broken plugin stops the factory before anything runs", () => {
  const shop = product();
  writePlugin(path.join(shop, "factory/plugins/targets/flyer"), { driver: "" });
  assert.match(runIn(shop, "node", ["factory/bin/config.mjs"]).stderr, /plugin targets\/flyer: driver\.sh does not define flyer_apply/);
});
