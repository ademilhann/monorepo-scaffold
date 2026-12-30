import { isRoleOn } from "./jobs.mjs";
import { STEPS } from "./plugins.mjs";

const TOKEN = "GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}";
const NO_TOKEN = 'GH_TOKEN: ""';
const TURNED_OFF = false;

export const stepNamesOf = ({ steps, pull_requests: switches = {} }) =>
  steps ?? STEPS.map(({ name }) => name).filter((name) => switches[name] !== TURNED_OFF);

export const stepsOf = ({ ci, agents }) =>
  stepNamesOf(ci)
    .map((name) => STEPS.find((step) => step.name === name))
    .filter(({ needs, role = "" }) => !needs.includes("agent") || (agents.ci_runner !== "none" && isRoleOn(agents, role)));

const indented = (depth, lines) => lines.map((line) => `${" ".repeat(depth)}${line}`);

const workflowStep = ({ name, blocks, env, run }) =>
  [
    `      - name: ${JSON.stringify(name)}`,
    "        if: ${{ !cancelled() }}",
    ...(blocks ? [] : ["        continue-on-error: true"]),
    "        env:",
    ...indented(10, env),
    "        run: |",
    ...indented(10, run),
  ].join("\n");

const readsFromHost = ({ needs, once }) => once || needs.includes("description") || needs.includes("comments");

const readStep = workflowStep({ name: "Read the pull request for the steps", env: [TOKEN], run: ["bash scripts/ci/step.sh read"] });

const commandOf = ({ name, rules }, command) =>
  rules === "base"
    ? [
        `HOME_OF_STEP="$RULES"; [ -f "$RULES/factory/plugins/steps/${name}/run.sh" ] || HOME_OF_STEP=.`,
        `bash "$HOME_OF_STEP/scripts/ci/step.sh" ${command} ${name}`,
      ]
    : [`bash scripts/ci/step.sh ${command} ${name}`];

const usesAgent = ({ needs }) => needs.includes("agent");

const keyOf = ({ secret: { name, env } }) => `${env}: \${{ secrets.${name} }}`;

const agentCommands = ({ secret: { name, env, optional }, install }) => [
  ...(optional ? [] : [`[ -n "$${env}" ] || { echo "The secret ${name} is not set, so this step is left out."; exit 0; }`]),
  ...install,
];

const runStep = (step, job) => {
  return workflowStep({
    name: step.title,
    blocks: step.blocks,
    env: [NO_TOKEN, ...(usesAgent(step) ? [keyOf(job)] : [])],
    run: [
      ...(step.once ? [`if bash scripts/ci/step.sh is-done ${step.name}; then exit 0; fi`] : []),
      ...(usesAgent(step) ? agentCommands(job) : []),
      ...commandOf(step, "run"),
    ],
  });
};

const publishStep = (step) => workflowStep({ name: `Publish: ${step.title}`, env: [TOKEN], run: commandOf(step, "publish") });

const keepRecords = [
  "      - name: Keep the records of the agent",
  "        if: ${{ !cancelled() }}",
  "        uses: actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4.6.2",
  "        with:",
  "          name: agent-records-${{ github.job }}-${{ strategy.job-index }}-${{ github.run_attempt }}",
  "          path: ${{ runner.temp }}/agent-records",
  "          if-no-files-found: ignore",
  "          retention-days: 7",
].join("\n");

const isRecorded = ({ ci }, steps) => Boolean(ci.agent?.records) && steps.some(usesAgent);

export const stageOf = (config, stage) => {
  const steps = stepsOf(config).filter((step) => step.stage === stage);
  return [
    ...(steps.some(readsFromHost) ? [readStep] : []),
    ...steps.flatMap((step) => [runStep(step, config.agents.jobs[step.name]), ...(step.writes.length > 0 ? [publishStep(step)] : [])]),
    ...(isRecorded(config, steps) ? [keepRecords] : []),
  ]
    .map((text) => `${text}\n`)
    .join("\n");
};
