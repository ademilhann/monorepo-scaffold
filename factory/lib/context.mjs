import { readFileSync } from "node:fs";
import path from "node:path";
import { areRequestsBuiltInCi } from "./config.mjs";
import { jobsOfWorkflows, VENDOR_ACTION } from "./jobs.mjs";
import { stageOf } from "./pipeline.mjs";
import { AGENTS, agentSecretNames, driverSecrets, registrySecretNames, runnerOf } from "./plugins.mjs";
import { fillTokens } from "./template.mjs";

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

const languagesOf = (config) => [
  ...new Set(["actions", ...config.projects.map((project) => SCANNED_LANGUAGES[project.stack]).filter(Boolean)]),
];

const secretLine = (name) => `${name}: \${{ secrets.${name} }}`;

const indented = (lines, depth = 10) => lines.map((line) => `${" ".repeat(depth)}${line}`).join("\n");

const vendorSteps = ({ tool }, values) => {
  const { folder } = AGENTS.find(({ name }) => name === tool);
  return fillTokens(readFileSync(path.join(folder, VENDOR_ACTION), "utf8").trimEnd(), values);
};

const commandStep = ({ way, secret, install }) => `    - name: Run the agent
      if: steps.agent.outputs.way == '${way}'
      shell: bash
      env:
        ${secret.env}: \${{ inputs.agent-secret }}
        GH_TOKEN: \${{ inputs.access == 'develop' && inputs.github-token || '' }}
        AGENT_JOB: \${{ inputs.job }}
        AGENT_LEVEL: \${{ inputs.level }}
        PROMPT: \${{ inputs.prompt }}
        ACCESS: \${{ inputs.access }}
        OUTPUT_DIR: \${{ inputs.output-dir }}
        MAX_TURNS: \${{ inputs.max-turns }}
      run: |
${indented(install, 8)}
        printf '%s' "$PROMPT" | bash scripts/agent/work.sh "$ACCESS" "$OUTPUT_DIR" "$MAX_TURNS"`;

const agentStepsOf = (config, values) => {
  const ways = new Map(jobsOfWorkflows(config).map((job) => [job.way, job]));
  return [...ways.values()].map((job) => (job.vendor ? vendorSteps(job, values) : commandStep(job))).join("\n\n");
};

const requestSetups = ({ projects }) =>
  projects
    .filter((project) => project.open_to_requests !== false)
    .map(({ path: place }) => `      - uses: ./.github/actions/setup-toolchain\n        with:\n          path: ${place}`)
    .join("\n\n");

const allowedBotsOf = ({ agents }) => (agents.bot_login ? `${agents.bot_login}[bot]` : "");

export const flagsOf = (config) => {
  const runner = config.agents.ci_runner;
  const clusters = Object.values(config.targets).filter((target) => target.provider === "kubernetes");
  return {
    agent: runner !== NOBODY,
    records: runner !== NOBODY && Boolean(config.ci.agent?.records),
    retro: runner !== NOBODY && Boolean(config.ci.retro?.enabled),
    request_builds: runner !== NOBODY && areRequestsBuiltInCi(config),
    code_scanning: Boolean(config.ci.security?.code_scanning),
    flows: Boolean(config.ci.flows.project),
    mobile: config.units.some((unit) => unit.role === "mobile"),
    units: config.units.length > 0,
    served: config.units.some((unit) => unit.served),
    kubernetes: clusters.length > 0,
    doks: clusters.some((target) => target.auth === "digitalocean"),
    kubeconfig: clusters.some((target) => target.auth !== "digitalocean"),
  };
};

const clusterAccess = ({ doks, kubeconfig }) => {
  const inputs = [
    ...(doks ? ["digitalocean-token: ${{ secrets.DIGITALOCEAN_ACCESS_TOKEN }}"] : []),
    ...(kubeconfig ? ["kubeconfig: ${{ secrets.KUBECONFIG }}"] : []),
  ];
  return inputs.length > 0 ? `        with:\n${indented(inputs)}` : "";
};

export const contextOf = (config) => {
  const flags = flagsOf(config);
  const runner = runnerOf(config) ?? AGENTS[0];
  const flowProject = config.projects.find((project) => project.name === config.ci.flows.project);
  const stage = (name) => stageOf(config, name);
  const names = (units) => units.map((unit) => unit.name);
  return {
    ...config,
    flags,
    project_names: names(config.projects),
    code_languages: languagesOf(config),
    unit_names: names(config.units),
    served_unit_names: names(config.units.filter((unit) => unit.served)),
    mobile_names: names(config.units.filter((unit) => unit.role === "mobile")),
    approvers_csv: config.repository.approvers.join(","),
    approvers_mention: config.repository.approvers.map((login) => `@${login}`).join(" "),
    first_agent_prefix: config.ci.branches.agent_prefixes[0],
    allowed_bots: allowedBotsOf(config),
    mention: runner?.mention ?? "",
    agent_secrets: indented(agentSecretNames(config).map((name) => `\${{ secrets.${name} }}`), 12),
    agent_steps: agentStepsOf(config, { ...config, allowed_bots: allowedBotsOf(config) }),
    request_setups: requestSetups(config),
    retro_workflow: flags.retro ? ', "Agent - Retro"' : "",
    steps_pull_request: stage("pull_request"),
    steps_project: stage("project"),
    steps_summary: stage("summary"),
    target_secrets: indented(driverSecrets(config).map(secretLine)),
    registry_secrets: indented(registrySecretNames(config).map(secretLine)),
    cluster_access: clusterAccess(flags),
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
