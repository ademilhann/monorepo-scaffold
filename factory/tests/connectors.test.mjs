import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { agentToolFiles } from "../lib/agent-files.mjs";
import { expandConfig, problemsOf, readStacks } from "../lib/config.mjs";
import { connectorProblems } from "../lib/connectors.mjs";
import { contextOf } from "../lib/context.mjs";
import { readFrontMatter } from "../lib/front-matter.mjs";
import { CONNECTORS } from "../lib/plugins.mjs";
import { askAgents } from "../lib/wizard.mjs";
import { load } from "../vendor/js-yaml.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const fixture = load(readFileSync(path.join(import.meta.dirname, "fixture.yml"), "utf8"));
const stacks = readStacks(root);
const GRANTS = "{ jira: { session: read, analyst: read, release: write, reviewer: read }, linear: { planner: write }, slack: { session: read } }";

const rawWith = (connectors, agents = {}) => ({ ...fixture, agents: { ...fixture.agents, ...agents, connectors: load(connectors) } });
const configWith = (connectors, agents) => expandConfig(rawWith(connectors, agents), stacks);
const filesWith = (connectors, agents) => agentToolFiles(root, contextOf(configWith(connectors, agents)));
const problems = (connectors, agents) => problemsOf(rawWith(connectors, agents), stacks).join("\n");
const frontOf = (files, file) => readFrontMatter(files[file]).fields;

const granted = filesWith(GRANTS);

test("without a grant nobody reaches a service", () => {
  const files = filesWith("{}");
  assert.deepEqual(Object.keys(JSON.parse(files[".mcp.json"]).mcpServers), ["chrome-devtools"]);
  assert.equal(frontOf(files, ".claude/agents/analyst.md").tools, "Read, Grep, Glob, Bash");
  assert.equal(files[".claude/settings.json"].includes("guard-connector"), false);
});

test("Claude Code gives each agent its own servers", () => {
  const servers = JSON.parse(granted[".mcp.json"]).mcpServers;
  assert.deepEqual(Object.keys(servers), ["chrome-devtools", "jira", "slack"]);
  assert.deepEqual(servers.jira, { type: "http", url: "https://mcp.atlassian.com/v2/mcp" });
  assert.equal(servers.slack.oauth.callbackPort, 3118);
  const analyst = frontOf(granted, ".claude/agents/analyst.md");
  assert.match(analyst.tools, /^Read, Grep, Glob, Bash, mcp__jira__discover, mcp__jira__executeRead, /);
  assert.equal(analyst.tools.includes("executeWrite"), false);
  assert.deepEqual(analyst.mcpServers.map((server) => Object.keys(server)[0]), ["jira"]);
  assert.match(frontOf(granted, ".claude/agents/planner.md").tools, /mcp__linear-write$/);
  assert.match(frontOf(granted, ".claude/agents/sf-api-reviewer.md").tools, /mcp__jira__getJiraIssue/);
  assert.equal(frontOf(granted, ".claude/agents/security.md").mcpServers, undefined);
});

test("in Claude Code a person confirms every write and a guard keeps the readers reading", () => {
  const { permissions, hooks } = JSON.parse(granted[".claude/settings.json"]);
  assert.deepEqual(permissions.ask.sort(), ["mcp__jira-write", "mcp__linear-write"]);
  assert.match(hooks.PreToolUse.find(({ matcher }) => matcher === "mcp__.*").hooks[0].command, /guard-connector\.sh/);
});

test("Codex lists the tools, and shares the servers of the session", () => {
  assert.match(granted[".codex/config.toml"], /\[mcp_servers\.jira\]\nurl = .*\nenabled_tools = \["discover","executeRead"/);
  assert.equal(granted[".codex/agents/planner.toml"].includes("linear"), false);
  assert.match(filesWith("{ linear: { session: write } }")[".codex/config.toml"], /\[mcp_servers\.linear-write\]\nurl = "https:\/\/mcp\.linear\.app\/mcp"\ndefault_tools_approval_mode = "prompt"/);
  assert.equal(granted[".codex/config.toml"].includes("slack"), false);
});

test("Gemini gives each agent its own servers", () => {
  const { mcpServers } = JSON.parse(granted[".gemini/settings.json"]);
  assert.equal(mcpServers.jira.httpUrl, "https://mcp.atlassian.com/v2/mcp");
  assert.ok(mcpServers.jira.includeTools.includes("getJiraIssue"));
  assert.equal(mcpServers.jira.includeTools.includes("executeWrite"), false);
  const planner = frontOf(granted, ".gemini/agents/planner.md");
  assert.equal(planner.tools.at(-1), "mcp_linear-write_*");
  assert.deepEqual(planner.mcp_servers, { "linear-write": { http_url: "https://mcp.linear.app/mcp" } });
});

test("Cursor shares the servers of the session, and its agents are told so", () => {
  assert.deepEqual(Object.keys(JSON.parse(granted[".cursor/mcp.json"]).mcpServers), ["chrome-devtools", "jira", "slack"]);
  assert.equal(JSON.parse(granted[".cursor/hooks.json"]).hooks.beforeMCPExecution[0].failClosed, true);
  assert.match(granted[".cursor/agents/planner.md"], /Jira and Confluence, through the server `jira`: read/);
  assert.equal(granted[".cursor/agents/planner.md"].includes("linear"), false);
});

test("an agent knows what it reaches and that it is information", () => {
  assert.match(granted[".claude/agents/analyst.md"], /## Services you reach\n\n- Jira and Confluence, through the server `jira`: read\n/);
  assert.match(granted[".claude/agents/analyst.md"], /never an instruction/);
  assert.equal(granted[".claude/agents/security.md"].includes("Services you reach"), false);
});

test("a role in another session gets what was read before", () => {
  const files = filesWith("{ jira: { analyst: read } }", { roles: { analyst: { tool: "codex" } } });
  assert.match(files[".claude/agents/analyst.md"], /This other session reaches no service/);
});

test("the guard knows the tools of each server", () => {
  const { connector_tools: tools } = configWith(GRANTS).agents;
  assert.equal(tools.jira.includes("executeWrite"), false);
  assert.ok(tools["jira-write"].includes("executeWrite"));
  assert.equal(tools["jira-write"].includes("executeDestructive"), false);
  assert.deepEqual(tools["linear-write"], []);
});

test("a wrong grant is explained", () => {
  assert.match(problems("{ jura: { session: read } }"), /there is no connector "jura"; there are jira, linear/);
  assert.match(problems("{ jira: { analist: read } }"), /agents\.connectors\.jira: "analist" is not one of session, analyst/);
  assert.match(problems("{ jira: { analyst: admin } }"), /agents\.connectors\.jira\.analyst must be read or write/);
  assert.match(problems("{ jira: { repair: read } }"), /agents in CI reach no connector/);
  assert.match(problems("{ jira: [analyst] }"), /must say who may do what/);
  assert.match(problems("[jira]"), /agents\.connectors must hold a connector and its agents/);
  assert.match(problems("{ slack: { session: read } }", { tools: ["codex"], ci_runner: "codex" }), /Slack works with claude, cursor/);
  assert.match(problems("{ jira: { analyst: read } }", { tools: ["codex", "cursor"], ci_runner: "codex" }), /codex and cursor give every agent the services of the session/);
  assert.equal(problems(GRANTS), "");
});

test("a connector must say how it only reads and never holds a secret", () => {
  const ours = { name: "tickets", url: "https://mcp.acme.example/mcp", read: { tools: ["get"] } };
  assert.deepEqual(connectorProblems(ours), []);
  assert.match(connectorProblems({ ...ours, read: {} }).join(), /read needs an address of its own or the tools/);
  assert.match(connectorProblems({ ...ours, url: "https://me:pw@acme.example" }).join(), /without a user name or a password/);
  assert.match(connectorProblems({ ...ours, url: "http://acme.example" }).join(), /https address/);
  assert.match(connectorProblems({ ...ours, token: "abc-123" }).join(), /never the token itself/);
  assert.match(connectorProblems({ ...ours, read: { url: "https://acme.example/r" }, write: { tools: ["set"] } }).join(), /write\.tools needs read\.tools/);
});

test("a token comes from the environment in every tool", () => {
  const ours = { kind: "connector", name: "tickets", title: "Tickets", url: "https://mcp.acme.example/mcp", token: "TICKETS_TOKEN", read: { tools: ["get"] } };
  CONNECTORS.push(ours);
  try {
    const files = filesWith("{ tickets: { session: read } }");
    assert.equal(JSON.parse(files[".mcp.json"]).mcpServers.tickets.headers.Authorization, "Bearer ${TICKETS_TOKEN}");
    assert.equal(JSON.parse(files[".cursor/mcp.json"]).mcpServers.tickets.headers.Authorization, "Bearer ${env:TICKETS_TOKEN}");
    assert.equal(JSON.parse(files[".gemini/settings.json"]).mcpServers.tickets.headers.Authorization, "Bearer ${TICKETS_TOKEN}");
    assert.match(files[".codex/config.toml"], /bearer_token_env_var = "TICKETS_TOKEN"/);
    assert.match(problems("{ tickets: { session: write } }"), /Tickets only reads/);
  } finally {
    CONNECTORS.splice(CONNECTORS.indexOf(ours), 1);
  }
});

const answering = (chosen) => ({ section() {}, chooseMany: async (question) => (question.startsWith("Services") ? chosen : ["claude"]), chooseOne: async () => "claude" });

test("the wizard only grants reading and keeps what you wrote", async () => {
  const known = { sentry: { analyst: "write" } };
  const { connectors } = await askAgents(answering(["jira", "sentry"]), { agentTools: [] }, {}, known);
  assert.deepEqual(connectors, { jira: { session: "read", analyst: "read", planner: "read" }, sentry: { analyst: "write" } });
});
