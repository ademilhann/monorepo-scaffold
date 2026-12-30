import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { expandConfig, problemsOf, readRaw, readStacks } from "../lib/config.mjs";
import { generatedFiles } from "../lib/render.mjs";
import { shipmentOf } from "../plugins/hosts/gitlab/ship.mjs";
import { load } from "../vendor/js-yaml.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const given = process.env.FACTORY_FILE;
process.env.FACTORY_FILE = path.join(root, "factory/tests/fixture.yml");
const fixture = readRaw(root);
if (given === undefined) delete process.env.FACTORY_FILE;
else process.env.FACTORY_FILE = given;

const raw = { ...fixture, repository: { ...fixture.repository, host: "gitlab" } };
const config = expandConfig(raw, readStacks(root));
const files = generatedFiles(root, config);
const pipeline = load(files[".gitlab-ci.yml"]);
const SETTINGS = new Set(["workflow", "stages", "variables", "default"]);

const jobsOf = (document) => Object.entries(document).filter(([name]) => !SETTINGS.has(name) && !name.startsWith("."));

const values = (more = {}) => ({
  ready: "true", units: config.units.filter(({ wave }) => wave > 0).map(({ name }) => name).join(" "), pending: "[]", watched: "true",
  bump: "minor", "merge-sha": "abc", PR_NUMBER: "7", ...more,
});

const problemsOfOrder = (document) =>
  jobsOf(document).flatMap(([name, { stage, needs = [] }]) =>
    needs
      .map((need) => (typeof need === "string" ? { job: need } : need))
      .filter(({ job, optional }) => {
        const other = document[job];
        return other ? document.stages.indexOf(other.stage) > document.stages.indexOf(stage) : !optional;
      })
      .map(({ job }) => `${name} needs ${job}`),
  );

test("a product on GitLab has GitLab's files and none of GitHub's", () => {
  assert.deepEqual(problemsOf(raw, readStacks(root)), []);
  const names = Object.keys(files);
  assert.ok([".gitlab-ci.yml", ".gitlab/release.yml", ".gitlab/merge_request_templates/Default.md"].every((name) => names.includes(name)));
  assert.deepEqual(names.filter((name) => name.startsWith(".github/")), []);
});

test("a job waits only for jobs of its own or an earlier stage", () => {
  const release = load(files[".gitlab/release.yml"]);
  const ships = [values(), values({ watched: "false" }), values({ operation: "rollback", units: "shop-api" }), { ready: "false" }];
  const known = config.units.find(({ served }) => served).name;
  ships[2].units = known;
  for (const document of [pipeline, release, ...ships.map((one) => shipmentOf(root, config, one))]) assert.deepEqual(problemsOfOrder(document), []);
});

test("a merge request runs one check for each project, and no job that holds a token", () => {
  const checks = jobsOf(pipeline).map(([name]) => name).filter((name) => name.startsWith("check:"));
  assert.deepEqual(checks, config.projects.map(({ name }) => `check:${name}`));
  const writing = ["publish", "release", "nothing"];
  for (const name of writing) assert.ok(pipeline[name].rules.every((rule) => !rule.if.includes("merge_request_event")), name);
  for (const [name, job] of jobsOf(pipeline).filter(([name]) => !writing.includes(name))) assert.equal(job.extends, ".merge-request", name);
});

test("whatever writes or deploys runs on the default branch only", () => {
  const rules = pipeline.workflow.rules.map((rule) => rule.if);
  assert.ok(rules.filter((rule) => !rule.includes("merge_request_event")).every((rule) => rule.startsWith(`$CI_COMMIT_BRANCH == "${config.repository.default_branch}"`)));
});

test("every event starts a job, because GitLab switches a silent webhook off", () => {
  assert.equal(pipeline.nothing.rules.at(-1).if, '$CI_PIPELINE_SOURCE == "trigger"');
  assert.equal(pipeline.nothing.rules.at(-1).allow_failure, true);
});

test("the merge of the factory itself does not start a second release", () => {
  const [first] = pipeline.release.rules;
  assert.equal(first.when, "never");
  assert.match(first.if, new RegExp(config.ci.labels.release_auto));
});

test("the merge a release makes does not cancel the release", () => {
  const release = load(files[".gitlab/release.yml"]);
  for (const { workflow } of [pipeline, release, shipmentOf(root, config, values())]) assert.equal(workflow.auto_cancel.on_new_commit, "none");
  const ofPull = pipeline.workflow.rules.find((rule) => rule.if.includes("merge_request_event"));
  assert.equal(ofPull.auto_cancel.on_new_commit, "interruptible");
});

test("an API is out before the pages that call it", () => {
  const shipment = shipmentOf(root, config, values());
  const wave = (number) => config.units.filter((unit) => unit.wave === number);
  const [page] = wave(2);
  const needed = shipment[`promote:${page.name}`].needs.map(({ job }) => job);
  for (const unit of wave(1).filter(({ served }) => served)) assert.ok(needed.includes(`deploy:${unit.name}`), unit.name);
});

test("a deploy waits for the tests and the image of its unit", () => {
  const { name } = config.units.find(({ served }) => served);
  const needs = shipmentOf(root, config, values())[`deploy:${name}`].needs.map((need) => need.job ?? need);
  assert.deepEqual(needs, [`promote:${name}`, `image:${name}`, `test:${name}`]);
});

test("nothing to release is one small job, and an unknown unit is refused", () => {
  assert.deepEqual(Object.keys(shipmentOf(root, config, { ready: "false" })), ["nothing"]);
  assert.throws(() => shipmentOf(root, config, { operation: "deploy", units: "nobody" }), /not a unit that is deployed/);
});

test("a server of your own needs the address of its registry", () => {
  const own = { ...raw, repository: { ...raw.repository, address: "https://git.acme.example" }, registry: { provider: "gitlab" } };
  assert.match(problemsOf(own, readStacks(root)).join("\n"), /registry\.image_prefix is missing: https:\/\/git\.acme\.example/);
  assert.deepEqual(problemsOf({ ...own, registry: { provider: "gitlab", image_prefix: "registry.acme.example/shop" } }, readStacks(root)), []);
});
