import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { readEnvFile, saveToEnvFile } from "../lib/env-file.mjs";
import { rulesetOf } from "../lib/github-setup.mjs";
import { agentToolsIn, repositoryFrom } from "../lib/machine.mjs";

const folder = mkdtempSync(path.join(tmpdir(), "setup-"));
after(() => rmSync(folder, { recursive: true }));

test("the default branch asks for the checks of factory.yml", () => {
  const { rules, conditions } = rulesetOf({
    repository: { default_branch: "trunk" },
    ci: { release: { required_checks: ["tests-passed"] } },
  });
  assert.deepEqual(conditions.ref_name.include, ["refs/heads/trunk"]);
  assert.deepEqual(rules.at(-1).parameters.required_status_checks, [{ context: "tests-passed" }]);
});

test("a secret is saved on its own line and read back", () => {
  const file = path.join(folder, "deploy.env");
  writeFileSync(file, "# the token\nTOKEN=\nOTHER='kept'\n");
  assert.equal(saveToEnvFile(file, "TOKEN", "a=b"), true);
  assert.equal(saveToEnvFile(file, "UNKNOWN", "x"), false);
  assert.deepEqual(readEnvFile(file), { TOKEN: "a=b", OTHER: "kept" });
  assert.match(readFileSync(file, "utf8"), /^# the token$/m);
  assert.equal(saveToEnvFile(file, "LATER", "y", { add: true }), true);
  assert.equal(readEnvFile(file).LATER, "y");
});

test("the repository comes from the remote, but never the scaffold itself", () => {
  assert.deepEqual(repositoryFrom("git@github.com:octo/shop.git"), { owner: "octo", name: "shop" });
  assert.deepEqual(repositoryFrom("https://github.com/octo/shop"), { owner: "octo", name: "shop" });
  assert.equal(repositoryFrom("https://github.com/octo/monorepo-scaffold.git").name, "");
});

test("the agent that runs the wizard wins over the ones that are only installed", () => {
  const has = (command) => command === "codex";
  assert.deepEqual(agentToolsIn({ env: { CLAUDECODE: "1" }, home: folder, has }), ["claude"]);
  assert.deepEqual(agentToolsIn({ env: {}, home: folder, has }), ["codex"]);
});
