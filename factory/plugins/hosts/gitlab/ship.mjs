import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../../../lib/config.mjs";
import { DOCKER_JOB, imageOf, KEEP_RUNNING, nodeImage, servicesOf } from "./images.mjs";

const JOBS = "factory/plugins/hosts/gitlab/jobs";
const NOTES = ".factory";
const FIRST_WAVE = 1;
const STAGES = { 1: "backends", 2: "apps" };
const KEPT_FOR = "3 days";

const valuesIn = (text) => Object.fromEntries(text.split("\n").filter(Boolean).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));

const words = (text = "") => text.split(" ").filter(Boolean);
const call = (script, ...args) => ["bash", `${JOBS}/${script}`, ...args].join(" ");
const kept = (paths) => ({ artifacts: { when: "always", expire_in: KEPT_FOR, paths } });
const from = (job, optional = false) => ({ job, artifacts: true, ...(optional && { optional: true }) });
const minutes = (count) => `${count} minutes`;

const NOTHING = { nothing: { image: "alpine:3", before_script: [], script: ["echo Nothing is released."], variables: { GIT_STRATEGY: "none" } } };

const environmentOf = ({ ci }, unit) => ({ name: `${ci.deploy.environment}/${unit.name}`, ...(unit.url && { url: unit.url }) });

const jobsOfUnit = (root, config, unit, { before, pending, values }) => {
  const { ci } = config;
  const project = config.projects.find(({ name }) => name === unit.project);
  const place = `${NOTES}/stages/${unit.name}`;
  const stage = STAGES[unit.wave];
  const promote = {
    stage,
    needs: before.map((job) => from(job)),
    variables: { BUMP: values.bump, MERGE_SHA: values["merge-sha"], PROMOTE: String(pending.includes(unit.name)) },
    script: [call("unit.sh", "promote", unit.name)],
    ...kept([place]),
  };
  if (!unit.served) return { [`promote:${unit.name}`]: promote };
  const services = servicesOf(project);
  return {
    [`promote:${unit.name}`]: promote,
    [`test:${unit.name}`]: {
      stage,
      image: imageOf(root, config, project),
      ...services,
      variables: { ...services.variables, PASSED_SUITES: values["passed-suites"] ?? "" },
      needs: [from(`promote:${unit.name}`)],
      timeout: minutes(ci.deploy.test_timeout_minutes),
      script: [call("unit.sh", "test", unit.name)],
    },
    [`image:${unit.name}`]: {
      stage,
      ...DOCKER_JOB,
      needs: [from(`promote:${unit.name}`)],
      timeout: minutes(ci.deploy.build_timeout_minutes),
      script: [call("unit.sh", "build", unit.name)],
      ...kept([place]),
    },
    [`deploy:${unit.name}`]: {
      stage,
      environment: environmentOf(config, unit),
      resource_group: `deploy-${unit.name}`,
      needs: [from(`promote:${unit.name}`), from(`image:${unit.name}`), `test:${unit.name}`],
      timeout: minutes(ci.deploy.deploy_timeout_minutes),
      script: [call("unit.sh", "deploy", unit.name)],
      ...kept([place]),
    },
  };
};

const lastJobOf = ({ served, name }) => `${served ? "deploy" : "promote"}:${name}`;

const head = (root, config, stages) => ({
  workflow: { auto_cancel: KEEP_RUNNING },
  stages,
  variables: { GIT_DEPTH: "0", NODE_VERSION_FILE: config.ci.toolchains.node_version_file },
  default: { image: nodeImage(root, config), before_script: [`. ${JOBS}/tools.sh`] },
});

const releaseOf = (root, config, values) => {
  const names = words(values.units);
  const units = config.units.filter(({ name, wave }) => names.includes(name) && wave in STAGES);
  const first = units.filter(({ wave }) => wave === FIRST_WAVE);
  const isWatched = values.watched === "true";
  const before = isWatched ? ["before"] : [];
  const plan = { pending: JSON.parse(values.pending || "[]"), values };
  const jobs = units.map((unit) =>
    jobsOfUnit(root, config, unit, { ...plan, before: unit.wave === FIRST_WAVE ? before : [...before, ...first.map(lastJobOf)] }),
  );
  const last = units.flatMap((unit) => (unit.served ? [`promote:${unit.name}`, `image:${unit.name}`, `deploy:${unit.name}`] : [`promote:${unit.name}`]));
  return {
    ...head(root, config, ["before", ...Object.values(STAGES), "finish"]),
    ...(isWatched && {
      before: { stage: "before", variables: { UNITS: values.units }, script: [call("before.sh")], ...kept([NOTES]) },
    }),
    ...Object.assign({}, ...jobs),
    finish: {
      stage: "finish",
      when: "always",
      needs: [...before, ...last].map((job) => from(job, true)),
      variables: {
        PR_NUMBER: values.PR_NUMBER ?? "",
        UNITS: values.units,
        BUMP: values.bump ?? "",
        MERGE_SHA: values["merge-sha"] ?? "",
        IRREVERSIBLE: values.irreversible ?? "",
        WATCHED: values.watched ?? "",
      },
      script: [call("finish.sh")],
    },
  };
};

const undoOf = (root, config, unit) => ({
  ...head(root, config, ["apps"]),
  [`undo:${unit.name}`]: {
    stage: "apps",
    environment: environmentOf(config, unit),
    resource_group: `deploy-${unit.name}`,
    script: [call("unit.sh", "undo", unit.name)],
  },
});

const byHand = (config, name) => {
  const unit = config.units.find((candidate) => candidate.name === name && candidate.served);
  if (!unit) throw new Error(`"${name}" is not a unit that is deployed`);
  return unit;
};

export const shipmentOf = (root, config, values) => {
  if (values.operation === "rollback") return undoOf(root, config, byHand(config, values.units));
  if (values.operation === "deploy") return releaseOf(root, config, { ...values, units: byHand(config, values.units).name });
  return values.ready === "true" && values.units ? releaseOf(root, config, values) : NOTHING;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(import.meta.dirname, "../../../..");
  console.log(JSON.stringify(shipmentOf(root, loadConfig(root), valuesIn(readFileSync(process.argv[2], "utf8"))), null, 2));
}
