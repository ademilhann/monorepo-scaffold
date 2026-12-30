import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { hostSetupOf } from "../host-setups.mjs";
import { AGENTS } from "../plugins.mjs";
import { probe } from "../probe.mjs";
import { isScaffold, leadsTo, nameOf } from "../repository.mjs";
import { startsAsProgram } from "../shelf.mjs";
import { isWindows } from "../system.mjs";
import { protectBranch, sendRules } from "./host.mjs";
import { doneWhen, optional } from "./state.mjs";

const GROUP = "Finish";
const PROPRIETARY = (holder, year) =>
  `Copyright (c) ${year} ${holder}. All rights reserved.\n\nNobody may use, copy, change or share this software without written permission of the copyright holder.\n`;

const trustSteps = ({ config, confirmed }) =>
  AGENTS.filter(({ name, trust }) => trust && config.agents.tools.includes(name)).map(({ name, trust }) => ({
    id: `${name}-hooks`,
    group: GROUP,
    title: trust.title,
    status: () => doneWhen(confirmed[`${name}-hooks`], "trusted", trust.why),
    run: async ({ prompt, memory }) => {
      prompt.tell(`${trust.how}\n`);
      if (await prompt.confirm("Did you do it?")) memory.confirm(`${name}-hooks`);
    },
  }));

const licenseText = async (kind, holder, { config, memory, root }) => {
  const year = new Date().getFullYear();
  if (kind === "proprietary") return PROPRIETARY(holder, year);
  if (kind === "mit") return readFileSync(path.join(root, "factory/LICENSE"), "utf8").replace(/^Copyright .*$/m, `Copyright (c) ${year} ${holder}`);
  const { NAME, licenseText: textFrom } = hostSetupOf(config);
  const text = await textFrom(kind, config, memory);
  if (!text) throw new Error(`${NAME} did not give the text of this license. Try again when you are signed in.`);
  return `${text}\n`;
};

const chooseLicense = async ({ prompt, facts, memory, root }) => {
  const kind = await prompt.chooseOne(
    "License of your product",
    [
      { value: "proprietary", label: "All rights reserved: nobody may use it without asking" },
      { value: "mit", label: "MIT: everyone may use it, even in closed products" },
      { value: "apache-2.0", label: "Apache 2.0: like MIT, and it covers patents" },
      { value: "agpl-3.0", label: "AGPL 3.0: whoever offers it has to share their changes" },
      { value: "none", label: "No file: the same as all rights reserved, but unsaid" },
    ],
    facts.host.isPrivate === false && facts.host.isThere ? "mit" : "proprietary",
    { help: "Says what others may do with your code. The factory itself stays under MIT, in factory/LICENSE." },
  );
  if (kind === "none") return memory.confirm("license", "none");
  const holder = await prompt.ask("Owner of the rights", { fallback: facts.raw.product.title, help: "You or your company, as it should stand in the license." });
  return writeFileSync(path.join(root, "LICENSE"), await licenseText(kind, holder, { config: facts.config, memory, root }));
};

const KINDS_OF_CHANGE = [
  { value: "feat", label: "Something new" },
  { value: "fix", label: "A repair" },
  { value: "docs", label: "Texts and documents" },
  { value: "chore", label: "Settings and everything else" },
];
const HAS_KIND = /^[a-z]+(\([\w-]+\))?: /;

const asSubject = (text) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`.replace(/\.$/, "");

const askMessage = async ({ facts, prompt }) => {
  const longest = facts.config.ci.commits.max_subject_length;
  const said = await prompt.ask("What did you change?", {
    fallback: facts.git.head ? "change the settings" : "set up the repository",
    help: "One short line in English, for the history. Everything in this folder is saved with it, except what git ignores: your keys and settings stay on this computer.",
    check: (text) => (text.length + "chore: ".length > longest ? `At most ${longest - "chore: ".length} characters.` : ""),
  });
  if (HAS_KIND.test(said)) return said;
  return `${await prompt.chooseOne("What kind of change is it?", KINDS_OF_CHANGE, "chore", { help: "It decides how the version number grows with the next release." })}: ${asSubject(said)}`;
};

export const markPrograms = (root) => {
  const added = spawnSync("git", ["-C", root, "diff", "--cached", "--name-only", "--diff-filter=A", "-z"], { encoding: "utf8" }).stdout.split("\0").filter(Boolean);
  const programs = added.filter((file) => startsAsProgram(path.join(root, file)));
  if (programs.length > 0) spawnSync("git", ["-C", root, "update-index", "-z", "--chmod=+x", "--stdin"], { input: programs.join("\0") });
};

const commit = async ({ facts, prompt, root, run }) => {
  if (!facts.git.isRepository) run("git", ["init", "--initial-branch", facts.config.repository.default_branch]);
  const { ok, text } = await probe("git", ["-C", root, "status", "--porcelain", "--untracked-files=all"]);
  const files = text.split("\n").filter(Boolean);
  if (ok && files.length === 0) return prompt.tell("Nothing changed since the last time.");
  prompt.tell(`${files.length} files changed${facts.git.hasSavedFactory || files.length > 12 ? "" : `:\n${files.map((line) => `    ${line}`).join("\n")}`}`);
  const message = await askMessage({ facts, prompt });
  if (!run("git", ["add", "--all"])) throw new Error("The files could not be added. The lines above say why.");
  if (isWindows) markPrograms(root);
  if (!run("git", ["commit", "--quiet", "--message", message])) throw new Error("The commit was refused. The lines above say why.");
  return undefined;
};

const push = async (session) => {
  const { facts, memory, prompt, run } = session;
  const { git, host, config } = facts;
  const { NAME, gitEnvironment, openRequest } = hostSetupOf(config);
  const address = `${config.repository.address}/${nameOf(config)}.git`;
  const send = (branch) => run("git", ["push", "--set-upstream", "origin", branch], { env: { ...process.env, ...gitEnvironment(config, memory) } });
  if (!git.remote) run("git", ["remote", "add", "origin", address]);
  else if (isScaffold(git.remote) && !nameOf(config).endsWith("/sf-scaffold")) run("git", ["remote", "set-url", "origin", address]);
  const isProtected = host.hasRules && git.branch === config.repository.default_branch;
  if (!isProtected) {
    prompt.tell(`Pushes ${git.branch} to ${nameOf(config)}.\n`);
    if (!send(git.branch)) throw new Error("The push was refused. The lines above say why.");
    return;
  }
  prompt.tell(`${git.branch} is protected, so this goes through a pull request.\n`);
  const branch = `chore/set-up-${git.head.slice(0, 7)}`;
  if (!run("git", ["switch", "--create", branch]) || !send(branch)) throw new Error("The push was refused. The lines above say why.");
  await openRequest(session, {
    base: git.branch,
    branch,
    title: "chore: change the set-up",
    body: `## Summary\nMade with make init-doctor.\n\n## ${config.ci.release.manual_steps_heading}\nNone`,
  });
  prompt.tell(`Look at it on ${NAME} and merge it. After that, make latest brings the merged version to this computer. In the panel it is called Get the newest version.`);
};

const leadsToProduct = (remote, config) => {
  return remote === "" || isScaffold(remote) || leadsTo(remote, config);
};

const isFirstPush = ({ git, host, config }) =>
  leadsToProduct(git.remote, config) &&
  git.branch === config.repository.default_branch && git.pushedHead === "" && !host.hasRules;

export const finishSteps = (facts) => {
  if (!facts.isCreated) return [];
  const { git, host, config, confirmed, hasLicense } = facts;
  const { NAME } = hostSetupOf(config);
  return [
    ...trustSteps(facts),
    { id: "license", group: GROUP, title: "License", status: () => doneWhen(hasLicense || confirmed.license, hasLicense ? "LICENSE" : "none, as you chose", "nobody knows what they may do with your code"), run: chooseLicense },
    { id: "commit", group: GROUP, title: "Commit", status: () => doneWhen(git.hasSavedFactory, git.head.slice(0, 7), git.head ? "factory.yml has changes that are not in git" : "nothing is in git yet"), run: commit },
    {
      id: "push",
      group: GROUP,
      title: `Push to ${NAME}`,
      needs: ["commit", "repository-there"],
      status: () => doneWhen(Boolean(git.head) && git.pushedHead === git.head, git.branch, `${NAME} does not have your latest commit`),
      run: push,
      apply: isFirstPush(facts) ? { what: `push ${git.branch}`, sendsCommit: true, run: push } : undefined,
    },
    {
      id: "rules",
      group: GROUP,
      title: `Protect ${config.repository.default_branch}`,
      needs: ["push"],
      status: () => (host.areRulesPaid ? optional("needs a public repository or a paid plan") : doneWhen(host.hasRules && !host.doRulesDiffer, "pull requests with green checks only", host.hasRules ? `its rules on ${NAME} are not the ones of factory.yml` : "everyone with access can push to it")),
      run: protectBranch,
      apply: { kind: host.hasRules ? "change" : "create", what: `let ${config.repository.default_branch} change only through pull requests with green checks`, run: sendRules },
    },
  ];
};
