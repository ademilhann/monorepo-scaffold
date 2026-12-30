import { agentFiles, asServers, fromRoot, GUARD_COMMAND, GUARD_CONNECTOR, hasConnectors, json, PROTECT_FILES, REPOSITORY, SECRET_SCAN, serverFile, sessionConnectors, skillFiles, startCommand } from "../../../lib/agent-parts.mjs";
import { withFrontMatter } from "../../../lib/front-matter.mjs";
import { roleModelOf } from "../../../lib/jobs.mjs";

const SKILLS = ".agents/skills";

const cursorAgent = (context, { fields, body }) =>
  withFrontMatter(
    {
      name: fields.name,
      description: fields.description,
      model: roleModelOf(context, "cursor", fields.name) || "inherit",
      readonly: !fields.writes,
    },
    body,
  );

const cursorServer = ({ url, token, client_id: clientId }) => ({
  url,
  ...(token && { headers: { Authorization: `Bearer \${env:${token}}` } }),
  ...(clientId && { auth: { CLIENT_ID: clientId } }),
});

const cursorHooks = (context) => ({
  version: 1,
  hooks: {
    ...(context.agents.start_skill && { sessionStart: [{ command: startCommand(REPOSITORY, SKILLS, " --flat") }] }),
    beforeShellExecution: [
      { command: fromRoot(SECRET_SCAN) },
      { command: fromRoot(GUARD_COMMAND), failClosed: true },
    ],
    preToolUse: [{ matcher: "Write|Edit", command: fromRoot(PROTECT_FILES), failClosed: true }],
    ...(hasConnectors(context) && { beforeMCPExecution: [{ command: fromRoot(GUARD_CONNECTOR), failClosed: true }] }),
  },
});

export const files = (context, { root, roles }) => ({
  ...agentFiles(".cursor/agents", "md", cursorAgent, context, roles),
  ...skillFiles(root, SKILLS, context),
  ...serverFile(root, ".cursor/mcp.json", context, asServers(sessionConnectors(context, "cursor"), cursorServer)),
  ".cursor/hooks.json": json(cursorHooks(context)),
});
