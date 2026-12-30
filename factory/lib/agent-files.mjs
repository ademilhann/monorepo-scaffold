import { rolesFor, rolesOf } from "./agent-parts.mjs";
import { AGENTS, partsOf } from "./plugins.mjs";

const MAKERS = await partsOf(AGENTS, "files.mjs");

export const agentToolFiles = (root, context) => {
  const roles = rolesOf(root, context);
  return Object.assign({}, ...context.agents.tools.map((tool) => MAKERS[tool].files(context, { root, roles: rolesFor(context, roles, tool) })));
};
