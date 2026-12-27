import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { readFrontMatter, withFrontMatter } from "./front-matter.mjs";
import { fillTokens } from "./template.mjs";

const REVIEWER = /^reviewer-(.+)\.md$/;
const FALLBACK_STACK = "custom";
const READ_TOOLS = "Read, Grep, Glob, Bash";
const WRITE_TOOLS = `${READ_TOOLS}, Write, Edit`;
const SUPERPOWERS = "superpowers@claude-plugins-official";

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

const readRole = (root, file, values) => {
  const text = readFileSync(path.join(root, "factory/roles", file), "utf8");
  return readFrontMatter(fillTokens(text, values), file);
};

const teamRoles = (root, context) =>
  readdirSync(path.join(root, "factory/roles"))
    .filter((file) => file.endsWith(".md") && !REVIEWER.test(file))
    .map((file) => readRole(root, file, context));

const reviewerRoles = (root, context) =>
  context.projects.map((project) => {
    const own = `reviewer-${project.stack}.md`;
    const file = existsSync(path.join(root, "factory/roles", own)) ? own : `reviewer-${FALLBACK_STACK}.md`;
    return readRole(root, file, { ...context, project });
  });

const claudeAgent = (context, { fields, body }) =>
  withFrontMatter(
    {
      name: fields.name,
      description: fields.description,
      tools: fields.writes ? WRITE_TOOLS : READ_TOOLS,
      model: context.agents.models.claude,
    },
    body,
  );

const cursorAgent = (context, { fields, body }) =>
  withFrontMatter(
    {
      name: fields.name,
      description: fields.description,
      model: context.agents.models.cursor || "inherit",
      readonly: !fields.writes,
    },
    body,
  );

const codexAgent = (context, { fields, body }) => {
  const model = context.agents.models.codex;
  return [
    `name = ${JSON.stringify(fields.name)}`,
    `description = ${JSON.stringify(fields.description)}`,
    ...(model ? [`model = ${JSON.stringify(model)}`] : []),
    `sandbox_mode = ${JSON.stringify(fields.writes ? "workspace-write" : "read-only")}`,
    `developer_instructions = ${JSON.stringify(body)}`,
    "",
  ].join("\n");
};

const filesBelow = (folder) =>
  readdirSync(folder, { recursive: true })
    .map(String)
    .filter((file) => statSync(path.join(folder, file)).isFile())
    .map((file) => file.split(path.sep).join("/"));

const skillFiles = (root, target) => {
  const folder = path.join(root, "factory/skills");
  return Object.fromEntries(
    filesBelow(folder).map((file) => [`${target}/${file}`, readFileSync(path.join(folder, file), "utf8")]),
  );
};

const SECRET_SCAN = { name: "secret-scan.sh", flags: " --hook" };
const GUARD_COMMAND = { name: "guard-command.sh" };
const PROTECT_FILES = { name: "protect-files.sh" };

const hookCommand = (root, { name, flags = "" }) => `bash "${root}/scripts/security/${name}"${flags}`;
const claudeHook = (script) => ({ type: "command", command: hookCommand("$CLAUDE_PROJECT_DIR", script) });
const fromRoot = (script) => hookCommand("$(git rev-parse --show-toplevel)", script);

const claudeSettings = (context) => ({
  $schema: "https://json.schemastore.org/claude-code-settings.json",
  ...(context.agents.superpowers && { enabledPlugins: { [SUPERPOWERS]: true } }),
  permissions: {
    deny: [`Read(/.${context.product.name}/**)`, "Read(/**/.env)", "Read(/**/.env.local)"],
  },
  hooks: {
    PreToolUse: [
      { matcher: "Bash", hooks: [SECRET_SCAN, GUARD_COMMAND].map(claudeHook) },
      { matcher: "Edit|Write|MultiEdit", hooks: [claudeHook(PROTECT_FILES)] },
    ],
  },
});

const codexHooks = () => ({
  hooks: {
    PreToolUse: [
      {
        matcher: "Bash",
        hooks: [SECRET_SCAN, GUARD_COMMAND].map((script) => ({ type: "command", command: fromRoot(script) })),
      },
      { matcher: "apply_patch|Edit|Write", hooks: [{ type: "command", command: fromRoot(PROTECT_FILES) }] },
    ],
  },
});

const cursorHooks = () => ({
  version: 1,
  hooks: {
    beforeShellExecution: [
      { command: fromRoot(SECRET_SCAN) },
      { command: fromRoot(GUARD_COMMAND), failClosed: true },
    ],
    preToolUse: [{ matcher: "Write|Edit", command: fromRoot(PROTECT_FILES), failClosed: true }],
  },
});

const agentFiles = (folder, extension, render, context, roles) =>
  Object.fromEntries(roles.map((role) => [`${folder}/${role.fields.name}.${extension}`, render(context, role)]));

export const agentToolFiles = (root, context) => {
  const roles = [...teamRoles(root, context), ...reviewerRoles(root, context)];
  const tools = context.agents.tools;
  return {
    ...(tools.includes("claude") && {
      ...agentFiles(".claude/agents", "md", claudeAgent, context, roles),
      ...skillFiles(root, ".claude/skills"),
      ".claude/settings.json": json(claudeSettings(context)),
    }),
    ...(tools.includes("codex") && {
      ...agentFiles(".codex/agents", "toml", codexAgent, context, roles),
      ".codex/hooks.json": json(codexHooks()),
    }),
    ...(tools.includes("cursor") && {
      ...agentFiles(".cursor/agents", "md", cursorAgent, context, roles),
      ".cursor/hooks.json": json(cursorHooks()),
    }),
    ...((tools.includes("codex") || tools.includes("cursor")) && skillFiles(root, ".agents/skills")),
  };
};
