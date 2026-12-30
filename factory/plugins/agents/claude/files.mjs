import { agentFiles, asServers, connectorsOf, GUARD_COMMAND, GUARD_CONNECTOR, hasConnectors, hookCommand, json, PROTECT_FILES, SECRET_SCAN, serverFile, sessionConnectors, skillFiles, startCommand, writers } from "../../../lib/agent-parts.mjs";
import { withFrontMatter } from "../../../lib/front-matter.mjs";
import { roleModelOf } from "../../../lib/jobs.mjs";

const READ_TOOLS = "Read, Grep, Glob, Bash";
const WRITE_TOOLS = `${READ_TOOLS}, Write, Edit`;
const SKILLS = ".claude/skills";
const PROJECT = "$CLAUDE_PROJECT_DIR";

const claudeServer = ({ url, token, client_id: clientId, callback_port: callbackPort }) => ({
  type: "http",
  url,
  ...(token && { headers: { Authorization: `Bearer \${${token}}` } }),
  ...(clientId && { oauth: { clientId, callbackPort } }),
});

const nameOfServer = ({ key }) => `mcp__${key}`;

const namesOfTools = (server) => (server.tools.length > 0 ? server.tools.map((tool) => `${nameOfServer(server)}__${tool}`) : [nameOfServer(server)]);

const claudeAgent = (context, { fields, body }) => {
  const servers = connectorsOf(context, fields.name, "claude");
  return withFrontMatter(
    {
      name: fields.name,
      description: fields.description,
      tools: [fields.writes ? WRITE_TOOLS : READ_TOOLS, ...servers.flatMap(namesOfTools)].join(", "),
      mcpServers: servers.length > 0 ? servers.map((server) => ({ [server.key]: claudeServer(server) })) : undefined,
      model: roleModelOf(context, "claude", fields.name),
    },
    body,
  );
};

const claudeHook = (script) => ({ type: "command", command: hookCommand(PROJECT, script) });

const claudeSettings = (context, asked) => ({
  $schema: "https://json.schemastore.org/claude-code-settings.json",
  cleanupPeriodDays: context.agents.history_days,
  permissions: {
    deny: [`Read(/.${context.product.name}/**)`, "Read(/**/.env)", "Read(/**/.env.local)"],
    ...(asked.length > 0 && { ask: asked }),
  },
  hooks: {
    ...(context.agents.start_skill && { SessionStart: [{ matcher: "startup|clear|compact", hooks: [{ type: "command", command: startCommand(PROJECT, SKILLS) }] }] }),
    PreToolUse: [
      { matcher: "Bash", hooks: [SECRET_SCAN, GUARD_COMMAND].map(claudeHook) },
      { matcher: "Edit|Write|MultiEdit", hooks: [claudeHook(PROTECT_FILES)] },
      ...(hasConnectors(context) ? [{ matcher: "mcp__.*", hooks: [claudeHook(GUARD_CONNECTOR)] }] : []),
    ],
  },
});

const everyWriter = (context, roles) => {
  const everybody = [sessionConnectors(context, "claude"), ...roles.map(({ fields }) => connectorsOf(context, fields.name, "claude"))];
  return [...new Set(everybody.flatMap(writers).map(nameOfServer))];
};

export const files = (context, { root, roles }) => ({
  ...agentFiles(".claude/agents", "md", claudeAgent, context, roles),
  ...skillFiles(root, SKILLS, context),
  ...serverFile(root, ".mcp.json", context, asServers(sessionConnectors(context, "claude"), claudeServer)),
  ".claude/settings.json": json(claudeSettings(context, everyWriter(context, roles))),
});
