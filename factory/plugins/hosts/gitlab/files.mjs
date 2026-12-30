import { dump } from "../../../vendor/js-yaml.mjs";
import { imageOf, KEEP_RUNNING, nodeImage, servicesOf } from "./images.mjs";

const JOBS = "factory/plugins/hosts/gitlab/jobs";
const NOTES = ".factory";
const PULL_REQUESTS = "pull-requests";
const LINE_WIDTH = 160;

const call = (script, ...args) => ["bash", `${JOBS}/${script}`, ...args].join(" ");
const kept = (when = "always") => ({ artifacts: { when, expire_in: "1 week", paths: [NOTES] } });
const ofPull = 'CI_PIPELINE_SOURCE == "merge_request_event"';
const ofEvent = 'CI_PIPELINE_SOURCE == "trigger"';
const ofHand = 'CI_PIPELINE_SOURCE == "web" && $UNIT';

const eventRules = ({ ci }) => ({
  own: `$TRIGGER_PAYLOAD =~ /"action":"merge"/ && $TRIGGER_PAYLOAD =~ /"title":"${ci.labels.release_auto}"/`,
  judged: '$TRIGGER_PAYLOAD =~ /"action":"(approved|merge)"/',
  edited: '$TRIGGER_PAYLOAD =~ /"description":\\{"previous"/',
  checked: `$TRIGGER_PAYLOAD =~ /"object_kind":"deployment","status":"(success|failed)"/ && $TRIGGER_PAYLOAD =~ /"environment":"${PULL_REQUESTS}\\//`,
});

const comment = (text) => `${text.trim().split("\n").map((line) => `# ${line}`.trimEnd()).join("\n")}\n`;

const yaml = (value) => dump(value, { lineWidth: LINE_WIDTH, noRefs: true });

const sections = (parts) => parts.map(([text, value]) => (text ? comment(text) : "") + yaml(value)).join("\n");

const checkOf = (root, config, project) => {
  const shared = config.projects.find(({ name }) => name === project.shares_with);
  const { variables, ...services } = servicesOf(project);
  return {
    [`check:${project.name}`]: {
      extends: ".merge-request",
      stage: "check",
      image: imageOf(root, config, project),
      ...services,
      ...(variables && { variables }),
      needs: ["prepare"],
      rules: [{ if: `$${ofPull}`, changes: [`${project.path}/**/*`, ...(shared ? [`${shared.path}/src/common/**/*`] : [])] }],
      timeout: `${config.ci.pull_requests.check_timeout_minutes} minutes`,
      script: [call("check.sh", project.name)],
      ...kept(),
    },
  };
};

const flowsOf = (root, config) => {
  const project = config.projects.find(({ name }) => name === config.ci.flows.project);
  if (!project) return {};
  return {
    flows: {
      extends: ".merge-request",
      stage: "check",
      image: imageOf(root, config, project),
      needs: ["prepare"],
      timeout: `${config.ci.flows.timeout_minutes} minutes`,
      script: [call("flows.sh")],
      ...kept(),
    },
  };
};

const pipelineOf = (root, config) => {
  const { own, judged, edited, checked } = eventRules(config);
  const main = `$CI_COMMIT_BRANCH == "${config.repository.default_branch}"`;
  const checks = [...config.projects.map(({ name }) => `check:${name}`), ...(config.ci.flows.project ? ["flows"] : [])];
  const served = config.units.filter((unit) => unit.served).map(({ name }) => name);
  const events = [
    { if: `$${ofEvent} && ${own}`, when: "never" },
    { if: `$${ofEvent} && ${judged}` },
    { if: `$${ofEvent} && ${edited}` },
  ];
  const releases = config.units.length > 0;
  return sections([
    [
      `A merge request runs prepare, rules, one check for each changed project and results. None of these jobs holds a token that may write.

Everything that writes, merges or deploys runs on ${config.repository.default_branch}, started by the webhook of the project, so a merge request can never
change the gate that merges it. The rules read the event GitLab sends as TRIGGER_PAYLOAD.`,
      {
        workflow: {
          name: "$PIPELINE_NAME",
          auto_cancel: KEEP_RUNNING,
          rules: [
            { if: `$${ofPull}`, variables: { PIPELINE_NAME: "Checks" }, auto_cancel: { on_new_commit: "interruptible" } },
            { if: `${main} && $${ofEvent} && ${own}`, variables: { PIPELINE_NAME: "Nothing to do" } },
            { if: `${main} && $${ofEvent} && ${judged}`, variables: { PIPELINE_NAME: "Release gate" } },
            { if: `${main} && $${ofEvent} && ${edited}`, variables: { PIPELINE_NAME: "Release gate" } },
            { if: `${main} && $${ofEvent} && ${checked}`, variables: { PIPELINE_NAME: "Results of a merge request" } },
            { if: `${main} && $${ofEvent}`, variables: { PIPELINE_NAME: "Nothing to do" } },
            { if: `${main} && $${ofHand}`, variables: { PIPELINE_NAME: "$OPERATION $UNIT" } },
          ],
        },
        stages: ["prepare", "check", "results", "gate", "release"],
        variables: {
          GIT_DEPTH: "0",
          NODE_VERSION_FILE: config.ci.toolchains.node_version_file,
          UNIT: { value: "", description: "What to deploy by hand. Leave it empty otherwise.", options: ["", ...served] },
          OPERATION: { value: "deploy", description: "deploy: build and roll out what the release branch holds. rollback: undo the last rollout.", options: ["deploy", "rollback"] },
        },
        default: { image: nodeImage(root, config), before_script: [`. ${JOBS}/tools.sh`] },
        ".merge-request": {
          interruptible: true,
          rules: [{ if: `$${ofPull}` }],
          variables: { HEAD_SHA: "$CI_COMMIT_SHA" },
        },
      },
    ],
    [
      "",
      {
        prepare: {
          extends: ".merge-request",
          stage: "prepare",
          timeout: `${config.ci.pull_requests.prepare_timeout_minutes} minutes`,
          script: [call("prepare.sh")],
          artifacts: { expire_in: "1 week", paths: [NOTES], reports: { dotenv: `${NOTES}/prepare.env` } },
        },
      },
    ],
    [
      "The steps of ci.steps, the secret scan and the tests of the factory.",
      { rules: { extends: ".merge-request", stage: "check", needs: ["prepare"], timeout: "20 minutes", script: [call("rules.sh")], ...kept() } },
    ],
    ...config.projects.map((project) => ["", checkOf(root, config, project)]),
    ...(config.ci.flows.project ? [["The critical flows, in a browser. The job ends at once when the change does not touch one.", flowsOf(root, config)]] : []),
    [
      `The verdict. The environment is no place: GitLab sends an event when a job that names one is over, and that event starts the
pipeline that writes the labels and comments and looks at the approval once more.`,
      {
        results: {
          extends: ".merge-request",
          stage: "results",
          when: "always",
          rules: [{ if: `$${ofPull}`, when: "always" }],
          needs: ["prepare", "rules", ...checks].map((job) => ({ job, artifacts: true, optional: true })),
          environment: { name: `${PULL_REQUESTS}/$CI_MERGE_REQUEST_IID`, auto_stop_in: "1 week" },
          script: [call("results.sh")],
          ...kept(),
        },
      },
    ],
    [
      "",
      {
        publish: {
          stage: "gate",
          rules: [{ if: `$${ofEvent} && ${checked}` }],
          timeout: "10 minutes",
          script: [call("publish.sh")],
        },
      },
    ],
    ...(releases
      ? [
          [
            "One release at a time: the versions noted for a rollback are only right while nothing else ships.",
            {
              release: {
                stage: "release",
                rules: [...events, { if: `$${ofEvent} && ${checked}` }, { if: `$${ofHand}` }],
                resource_group: "release",
                trigger: { include: ".gitlab/release.yml", strategy: "depend", forward: { pipeline_variables: true, yaml_variables: true } },
              },
            },
          ],
        ]
      : []),
    [
      "GitLab switches a webhook off when its events start no pipeline, so the others get a job that nobody runs.",
      {
        nothing: {
          stage: "gate",
          rules: [
            { if: `$${ofEvent} && ${own}`, when: "manual", allow_failure: true },
            ...(releases ? events.slice(1).map((rule) => ({ ...rule, when: "never" })) : []),
            { if: `$${ofEvent} && ${checked}`, when: "never" },
            { if: `$${ofEvent}`, when: "manual", allow_failure: true },
          ],
          script: ["true"],
        },
      },
    ],
  ]);
};

const releaseOf = (root, config) =>
  sections([
    [
      "Started by the job release of .gitlab-ci.yml. The gate reads the approval and the checks itself, merges the approved commit and writes ship.yml: one set of jobs for each unit.",
      {
        workflow: { auto_cancel: KEEP_RUNNING },
        stages: ["gate", "ship"],
        variables: { GIT_DEPTH: "0", NODE_VERSION_FILE: config.ci.toolchains.node_version_file },
        default: { image: nodeImage(root, config), before_script: [`. ${JOBS}/tools.sh`] },
      },
    ],
    ["", { gate: { stage: "gate", timeout: "15 minutes", script: [call("gate.sh")], artifacts: { expire_in: "3 days", paths: ["ship.yml"] } } }],
    [
      "",
      {
        ship: {
          stage: "ship",
          needs: ["gate"],
          trigger: { include: [{ artifact: "ship.yml", job: "gate" }], strategy: "depend", forward: { pipeline_variables: false, yaml_variables: false } },
        },
      },
    ],
  ]);

export const filesOf = ({ root, config, notice }) => [
  [".gitlab-ci.yml", notice + pipelineOf(root, config)],
  ...(config.units.length > 0 ? [[".gitlab/release.yml", notice + releaseOf(root, config)]] : []),
];
