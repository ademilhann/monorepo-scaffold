const SERVED = ["kubernetes", "railway", "coolify"];
const NOBODY = "none";

const SCANNED_LANGUAGES = {
  go: "go",
  ai: "go",
  requests: "go",
  node: "javascript-typescript",
  react: "javascript-typescript",
  expo: "javascript-typescript",
  python: "python",
};

const RUNNERS = {
  claude: {
    secret: "CLAUDE_CODE_OAUTH_TOKEN",
    env: "CLAUDE_CODE_OAUTH_TOKEN",
    mention: "@claude",
    install: [
      'npm install --silent --prefix "$RUNNER_TEMP/agent" @anthropic-ai/claude-code',
      'export PATH="$RUNNER_TEMP/agent/node_modules/.bin:$PATH"',
    ],
  },
  codex: {
    secret: "OPENAI_API_KEY",
    env: "CODEX_API_KEY",
    mention: "@codex",
    install: [
      'npm install --silent --prefix "$RUNNER_TEMP/agent" @openai/codex',
      'export PATH="$RUNNER_TEMP/agent/node_modules/.bin:$PATH"',
    ],
  },
  cursor: {
    secret: "CURSOR_API_KEY",
    env: "CURSOR_API_KEY",
    mention: "@cursor",
    install: [
      'curl -fsSL https://cursor.com/install -o "$RUNNER_TEMP/install-cursor.sh"',
      'bash "$RUNNER_TEMP/install-cursor.sh"',
      'export PATH="$HOME/.local/bin:$PATH"',
    ],
  },
};

export const agentSecretOf = (config) => RUNNERS[config.agents.ci_runner]?.secret ?? "";

const languagesOf = (config) => [
  ...new Set(["actions", ...config.projects.map((project) => SCANNED_LANGUAGES[project.stack]).filter(Boolean)]),
];

const indented = (lines) => lines.map((line) => `          ${line}`).join("\n");

export const flagsOf = (config) => {
  const runner = config.agents.ci_runner;
  const clusters = Object.values(config.targets).filter((target) => target.provider === "kubernetes");
  return {
    agent: runner !== NOBODY,
    digest: runner !== NOBODY && config.ci.pull_requests.digest,
    runner_claude: runner === "claude",
    runner_codex: runner === "codex",
    runner_cursor: runner === "cursor",
    red_proof: config.ci.pull_requests.red_proof,
    test_guard: config.ci.pull_requests.test_guard,
    code_scanning: Boolean(config.ci.security?.code_scanning),
    flows: Boolean(config.ci.flows.project),
    mobile: config.units.some((unit) => unit.role === "mobile"),
    units: config.units.length > 0,
    served: config.units.some((unit) => SERVED.includes(unit.provider)),
    kubernetes: clusters.length > 0,
    doks: clusters.some((target) => target.auth === "digitalocean"),
    kubeconfig: clusters.some((target) => target.auth !== "digitalocean"),
  };
};

export const contextOf = (config) => {
  const flags = flagsOf(config);
  const runner = RUNNERS[config.agents.ci_runner] ?? RUNNERS.claude;
  const flowProject = config.projects.find((project) => project.name === config.ci.flows.project);
  const names = (units) => units.map((unit) => unit.name);
  return {
    ...config,
    flags,
    project_names: names(config.projects),
    code_languages: languagesOf(config),
    unit_names: names(config.units),
    served_unit_names: names(config.units.filter((unit) => SERVED.includes(unit.provider))),
    mobile_names: names(config.units.filter((unit) => unit.role === "mobile")),
    approvers_csv: config.repository.approvers.join(","),
    approvers_mention: config.repository.approvers.map((login) => `@${login}`).join(" "),
    first_agent_prefix: config.ci.branches.agent_prefixes[0],
    allowed_bots: config.agents.bot_login ? `${config.agents.bot_login}[bot]` : "",
    mention: runner.mention,
    agent_secret: runner.secret,
    agent_secret_env: runner.env,
    install_agent: indented(runner.install),
    flow_path: flowProject?.path ?? "",
    flows_need: flags.flows ? ", flows" : "",
    flows_result: flags.flows ? "${{ needs.flows.result }}" : "skipped",
    mobile_need: flags.mobile ? ", mobile" : "",
    mobile_report_needs: flags.mobile ? ", promote-mobile, publish-store" : "",
    promote_mobile_result: flags.mobile ? "${{ needs.promote-mobile.result }}" : "skipped",
    publish_store_result: flags.mobile ? "${{ needs.publish-store.result }}" : "skipped",
    mobile_revert_result: flags.mobile ? "${{ needs.mobile.result }}" : "skipped",
  };
};
