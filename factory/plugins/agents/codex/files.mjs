import { agentFiles, asServers, fromRoot, GUARD_COMMAND, json, PROTECT_FILES, REPOSITORY, SECRET_SCAN, serverSettings, sessionConnectors, skillFiles, startCommand } from "../../../lib/agent-parts.mjs";
import { WRITE } from "../../../lib/connectors.mjs";
import { roleModelOf } from "../../../lib/jobs.mjs";

const SKILLS = ".agents/skills";

const codexAgent = (context, { fields, body }) => {
  const model = roleModelOf(context, "codex", fields.name);
  return [
    `name = ${JSON.stringify(fields.name)}`,
    `description = ${JSON.stringify(fields.description)}`,
    ...(model ? [`model = ${JSON.stringify(model)}`] : []),
    `sandbox_mode = ${JSON.stringify(fields.writes ? "workspace-write" : "read-only")}`,
    `developer_instructions = ${JSON.stringify(body)}`,
    "",
  ].join("\n");
};

const codexHooks = ({ agents }) => ({
  hooks: {
    ...(agents.start_skill && { SessionStart: [{ matcher: "startup|clear|compact", hooks: [{ type: "command", command: startCommand(REPOSITORY, SKILLS) }] }] }),
    PreToolUse: [
      {
        matcher: "Bash",
        hooks: [SECRET_SCAN, GUARD_COMMAND].map((script) => ({ type: "command", command: fromRoot(script) })),
      },
      { matcher: "apply_patch|Edit|Write", hooks: [{ type: "command", command: fromRoot(PROTECT_FILES) }] },
    ],
  },
});

const tomlTable = (name, values) => [`[${name}]`, ...Object.entries(values).map(([key, value]) => `${key} = ${JSON.stringify(value)}`), ""];

const codexServer = ({ url, access, tools, token }) => ({
  url,
  ...(token && { bearer_token_env_var: token }),
  ...(tools.length > 0 && { enabled_tools: tools }),
  ...(access === WRITE && { default_tools_approval_mode: "prompt" }),
});

const codexServers = ({ mcpServers = {} }) => {
  const tables = Object.entries(mcpServers).flatMap(([name, { env, ...server }]) => [
    ...tomlTable(`mcp_servers.${name}`, server),
    ...(env ? tomlTable(`mcp_servers.${name}.env`, env) : []),
  ]);
  return tables.length > 0 ? { ".codex/config.toml": tables.join("\n") } : {};
};

export const files = (context, { root, roles }) => ({
  ...agentFiles(".codex/agents", "toml", codexAgent, context, roles),
  ...skillFiles(root, SKILLS, context),
  ...codexServers(serverSettings(root, context, asServers(sessionConnectors(context, "codex"), codexServer))),
  ".codex/hooks.json": json(codexHooks(context)),
});
