import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { probe } from "../facts.mjs";
import { repositoryFrom } from "../machine.mjs";
import { nameOf, protectBranch, sendRules } from "./github.mjs";
import { doneWhen, optional } from "./state.mjs";

const GROUP = "Finish";
const SCAFFOLD = /sf-scaffold(\.git)?$/;
const PLUGINS = {
  codex: "In Codex open /plugins, search for superpowers and install it. Then trust the hooks of this repository with /hooks.",
  cursor: "In the agent chat of Cursor run /add-plugin superpowers.",
};
const PROPRIETARY = (holder, year) =>
  `Copyright (c) ${year} ${holder}. All rights reserved.\n\nNobody may use, copy, change or share this software without written permission of the copyright holder.\n`;

const pluginSteps = ({ config, confirmed }) =>
  config.agents.superpowers
    ? config.agents.tools
        .filter((tool) => PLUGINS[tool])
        .map((tool) => ({
          id: `superpowers-${tool}`,
          group: GROUP,
          title: `Superpowers in ${tool[0].toUpperCase()}${tool.slice(1)}`,
          status: () => doneWhen(confirmed[`superpowers-${tool}`], "installed", "only you can add a plugin there"),
          run: async ({ prompt, memory }) => {
            prompt.tell(`${PLUGINS[tool]}\n`);
            if (await prompt.confirm("Did you do it?")) memory.confirm(`superpowers-${tool}`);
          },
        }))
    : [];

const licenseText = async (kind, holder, root) => {
  const year = new Date().getFullYear();
  if (kind === "proprietary") return PROPRIETARY(holder, year);
  if (kind === "mit") return readFileSync(path.join(root, "factory/LICENSE"), "utf8").replace(/^Copyright .*$/m, `Copyright (c) ${year} ${holder}`);
  const { ok, text } = await probe("gh", ["api", `licenses/${kind}`, "--jq", ".body"]);
  if (!ok) throw new Error("GitHub did not give the text of this license. Try again when you are signed in.");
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
    facts.github.isPrivate === false && facts.github.isThere ? "mit" : "proprietary",
    { help: "Says what others may do with your code. The factory itself stays under MIT, in factory/LICENSE." },
  );
  if (kind === "none") return memory.confirm("license", "none");
  const holder = await prompt.ask("Owner of the rights", { fallback: facts.raw.product.title, help: "You or your company, as it should stand in the license." });
  return writeFileSync(path.join(root, "LICENSE"), await licenseText(kind, holder, root));
};

const commit = async ({ facts, prompt, root, run }) => {
  if (!facts.git.isRepository) run("git", ["init", "--initial-branch", facts.config.repository.default_branch]);
  const { text } = await probe("git", ["-C", root, "status", "--porcelain", "--untracked-files=all"]);
  const files = text.split("\n").filter(Boolean);
  prompt.tell(`${files.length} files changed${facts.git.hasSavedFactory || files.length > 12 ? "" : `:\n${files.map((line) => `    ${line}`).join("\n")}`}`);
  const message = await prompt.ask("Commit message", { fallback: "chore: set up the repository", help: "Everything in this folder goes into one commit, except what git ignores: your keys and settings stay on this machine." });
  if (!run("git", ["add", "--all"]) || !run("git", ["commit", "--quiet", "--message", message])) throw new Error("The commit was refused. The lines above say why.");
};

const push = async (session) => {
  const { facts, prompt, run, gh } = session;
  const { git, github, config } = facts;
  const address = `https://github.com/${nameOf(config)}.git`;
  if (!git.remote) run("git", ["remote", "add", "origin", address]);
  else if (SCAFFOLD.test(git.remote) && !nameOf(config).endsWith("/sf-scaffold")) run("git", ["remote", "set-url", "origin", address]);
  const isProtected = github.hasRules && git.branch === config.repository.default_branch;
  if (!isProtected) {
    prompt.tell(`Pushes ${git.branch} to ${nameOf(config)}.\n`);
    if (!run("git", ["push", "--set-upstream", "origin", git.branch])) throw new Error("The push was refused. The lines above say why.");
    return;
  }
  prompt.tell(`${git.branch} is protected, so this goes through a pull request.\n`);
  const branch = `chore/set-up-${git.head.slice(0, 7)}`;
  if (!run("git", ["switch", "--create", branch]) || !run("git", ["push", "--set-upstream", "origin", branch])) throw new Error("The push was refused. The lines above say why.");
  gh.do("pull request", ["pr", "create", "--repo", nameOf(config), "--base", git.branch, "--head", branch, "--title", "chore: change the set-up", "--body", `## Summary\nMade with make init-doctor.\n\n## ${config.ci.release.manual_steps_heading}\nNone`]);
  prompt.tell(`Merge it on GitHub. After that: git fetch && git switch ${git.branch} && git reset --keep origin/${git.branch}`);
};

const leadsToProduct = (remote, config) => {
  const { owner, name } = repositoryFrom(remote);
  return remote === "" || SCAFFOLD.test(remote) || `${owner}/${name}` === nameOf(config);
};

const isFirstPush = ({ git, github, config }) =>
  leadsToProduct(git.remote, config) &&
  git.branch === config.repository.default_branch && git.pushedHead === "" && !github.hasRules;

export const finishSteps = (facts) => {
  if (!facts.isCreated) return [];
  const { git, github, config, confirmed, hasLicense } = facts;
  return [
    ...pluginSteps(facts),
    { id: "license", group: GROUP, title: "License", status: () => doneWhen(hasLicense || confirmed.license, hasLicense ? "LICENSE" : "none, as you chose", "nobody knows what they may do with your code"), run: chooseLicense },
    { id: "commit", group: GROUP, title: "Commit", status: () => doneWhen(git.hasSavedFactory, git.head.slice(0, 7), git.head ? "factory.yml has changes that are not in git" : "nothing is in git yet"), run: commit },
    {
      id: "push",
      group: GROUP,
      title: "Push to GitHub",
      needs: ["commit", "repository-there"],
      status: () => doneWhen(Boolean(git.head) && git.pushedHead === git.head, git.branch, "GitHub does not have your latest commit"),
      run: push,
      apply: isFirstPush(facts) ? { what: `push ${git.branch}`, run: push } : undefined,
    },
    {
      id: "rules",
      group: GROUP,
      title: `Protect ${config.repository.default_branch}`,
      needs: ["push"],
      status: () => (github.areRulesPaid ? optional("needs a public repository or a paid plan") : doneWhen(github.hasRules, "pull requests with green checks only", "everyone with access can push to it")),
      run: protectBranch,
      apply: { what: `let ${config.repository.default_branch} change only through pull requests with green checks`, run: sendRules },
    },
  ];
};
