import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { loadConfig } from "../lib/config.mjs";
import { readEnvFile, saveToEnvFile } from "../lib/env-file.mjs";
import { labelsOf, rulesetOf } from "../lib/github-setup.mjs";
import { envFolder } from "../lib/local-env.mjs";
import { run } from "../lib/machine.mjs";
import { openPrompt } from "../lib/prompt.mjs";
import { githubSecrets } from "../lib/secrets.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const config = loadConfig(root);
const repository = `${config.repository.owner}/${config.repository.name}`;
const deployEnv = path.join(root, envFolder(config), "deploy.env");

const api = (method, place, body) =>
  run("gh", ["api", "-X", method, `repos/${repository}${place}`, ...(body ? ["--input", "-"] : [])], {
    input: body && JSON.stringify(body),
  });

const report = (prompt, what, { ok, problem }) =>
  prompt.say(ok ? `  done    ${what}` : `  FAILED  ${what}: ${problem.split("\n")[0]}`);

const readFilePath = (answer) => readFileSync(answer.replace(/^~(?=\/)/, homedir()), "utf8");

const valueOf = async (prompt, secret, known) => {
  if (known[secret.name]) return known[secret.name];
  const later = secret.optional ? "optional, Enter skips it" : "Enter skips it for now";
  prompt.say(`\n${secret.name}: ${secret.purpose} (${later})`);
  if (secret.multiline) {
    const file = await prompt.ask("  Path of the file that holds it");
    return file && readFilePath(file);
  }
  const value = await prompt.secret("  Value");
  if (value) saveToEnvFile(deployEnv, secret.name, value);
  return value;
};

const sendSecrets = async (prompt) => {
  const present = new Set(run("gh", ["api", `repos/${repository}/actions/secrets?per_page=100`, "--jq", ".secrets[].name"]).text.split("\n"));
  const known = readEnvFile(deployEnv);
  const missing = [];
  for (const secret of githubSecrets(config)) {
    if (present.has(secret.name) && !(await prompt.confirm(`${secret.name} is set. Replace it?`, false))) continue;
    const value = await valueOf(prompt, secret, known);
    if (value) report(prompt, secret.name, run("gh", ["secret", "set", secret.name, "--repo", repository], { input: value }));
    else if (!secret.optional && !present.has(secret.name)) missing.push(secret.name);
  }
  return missing;
};

const createLabels = (prompt) => {
  for (const { name, color, description } of labelsOf(config)) {
    const created = api("POST", "/labels", { name, color, description });
    const result = created.ok ? created : api("PATCH", `/labels/${encodeURIComponent(name)}`, { color, description });
    report(prompt, `label ${name}`, result);
  }
};

const protectBranch = (prompt) => {
  const ruleset = rulesetOf(config);
  const id = run("gh", ["api", `repos/${repository}/rulesets`, "--jq", `.[] | select(.name == "${ruleset.name}") | .id`]).text;
  report(prompt, `rules of ${config.repository.default_branch}`, id ? api("PUT", `/rulesets/${id}`, ruleset) : api("POST", "/rulesets", ruleset));
};

const main = async (prompt) => {
  if (!run("gh", ["api", "user"]).ok) throw new Error("The GitHub CLI is missing or signed out. Install gh, then run gh auth login.");
  if (!api("GET", "").ok) throw new Error(`${repository} does not exist or you cannot reach it. Check repository in factory.yml.`);
  prompt.say(`Setting up ${repository}.\n`);
  if (await prompt.confirm("Create the labels?")) createLabels(prompt);
  if (await prompt.confirm(`Protect ${config.repository.default_branch}: pull requests only, with green checks?`)) protectBranch(prompt);
  if (await prompt.confirm(`Create the ${config.ci.deploy.environment} environment?`)) {
    report(prompt, "environment", api("PUT", `/environments/${config.ci.deploy.environment}`));
  }
  const missing = (await prompt.confirm("Send the secrets? The ones in deploy.env go first.")) ? await sendSecrets(prompt) : [];
  prompt.say(missing.length > 0 ? `\nStill missing: ${missing.join(", ")}. Run this again when you have them.` : "\nGitHub is ready.");
};

const prompt = openPrompt();
try {
  await main(prompt);
} catch (error) {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
} finally {
  prompt.close();
}
