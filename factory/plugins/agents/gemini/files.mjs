import { agentFiles, asServers, connectorsOf, fromRoot, GUARD_COMMAND, json, PROTECT_FILES, REPOSITORY, SECRET_SCAN, serverSettings, sessionConnectors, skillFiles, startCommand } from "../../../lib/agent-parts.mjs";
import { withFrontMatter } from "../../../lib/front-matter.mjs";
import { roleModelOf } from "../../../lib/jobs.mjs";

const SKILLS = ".agents/skills";
const READ_TOOLS = ["read_file", "grep_search", "glob", "list_directory", "run_shell_command", "activate_skill"];
const WRITE_TOOLS = [...READ_TOOLS, "write_file", "replace"];

const headersOf = ({ token }) => token && { headers: { Authorization: `Bearer \${${token}}` } };

const sessionServer = (server) => ({ httpUrl: server.url, ...headersOf(server), ...(server.tools.length > 0 && { includeTools: server.tools }) });

const agentServer = (server) => ({ http_url: server.url, ...headersOf(server), ...(server.tools.length > 0 && { include_tools: server.tools }) });

const geminiAgent = (context, { fields, body }) => {
  const servers = connectorsOf(context, fields.name, "gemini");
  return withFrontMatter(
    {
      name: fields.name,
      description: fields.description,
      tools: [...(fields.writes ? WRITE_TOOLS : READ_TOOLS), ...servers.map(({ key }) => `mcp_${key}_*`)],
      mcp_servers: servers.length > 0 ? asServers(servers, agentServer) : undefined,
      model: roleModelOf(context, "gemini", fields.name) || "inherit",
    },
    body,
  );
};

const command = (line) => ({ type: "command", command: line });

const geminiSettings = ({ agents }, servers) => ({
  ...servers,
  context: { fileName: ["AGENTS.md"] },
  general: { sessionRetention: { enabled: true, maxAge: `${agents.history_days}d` } },
  hooks: {
    ...(agents.start_skill && { SessionStart: [{ hooks: [command(startCommand(REPOSITORY, SKILLS))] }] }),
    BeforeTool: [
      { matcher: "^run_shell_command$", hooks: [SECRET_SCAN, GUARD_COMMAND].map((script) => command(fromRoot(script))) },
      { matcher: "^(write_file|replace)$", hooks: [command(fromRoot(PROTECT_FILES))] },
    ],
  },
});

export const files = (context, { root, roles }) => ({
  ...agentFiles(".gemini/agents", "md", geminiAgent, context, roles),
  ...skillFiles(root, SKILLS, context),
  ".gemini/settings.json": json(geminiSettings(context, serverSettings(root, context, asServers(sessionConnectors(context, "gemini"), sessionServer)))),
});
