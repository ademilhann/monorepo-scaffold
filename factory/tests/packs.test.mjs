import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { isWindows } from "../lib/system.mjs";
import { expandConfig, loadConfig, newPacks, packsFor, problemsOf, readStacks } from "../lib/config.mjs";
import { originOf } from "../lib/own-skills.mjs";
import { clashesOf, packProblems, takePack } from "../lib/packs.mjs";
import { driftOf, syncFiles } from "../lib/render.mjs";
import { readPacks } from "../lib/plugins.mjs";
import { askAgents, askSkills } from "../lib/wizard.mjs";
import { load } from "../vendor/js-yaml.mjs";

const source = path.resolve(import.meta.dirname, "../..");
const fixture = load(readFileSync(path.join(import.meta.dirname, "fixture.yml"), "utf8"));
const stacks = readStacks(source);
const place = mkdtempSync(path.join(tmpdir(), "packs-"));
after(() => rmSync(place, { recursive: true }));

const agentsWith = (agents) => expandConfig({ ...fixture, agents: { tools: ["claude"], ci_runner: "none", ...agents } }, stacks).agents;
const PICTURE = Buffer.from([1, 0, 2, 255]);

const git = (folder, ...args) =>
  spawnSync("git", ["-C", folder, "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.hooksPath=/dev/null", ...args], { encoding: "utf8" }).stdout.trim();

const writeSkill = (folder, name, text = "Do it.") => {
  mkdirSync(path.join(folder, name), { recursive: true });
  writeFileSync(path.join(folder, name, "SKILL.md"), `---\nname: ${name}\ndescription: ${name}\n---\n${text}\n`);
};

const repositoryOf = (name, folder = "skills") => {
  const root = path.join(place, name);
  const skills = path.join(root, folder);
  writeSkill(skills, `using-${name}`, `Load ${name}:sketching first, never ${name}:other.`);
  writeSkill(skills, "sketching");
  writeFileSync(path.join(skills, "sketching/draw.sh"), "#!/usr/bin/env bash\n");
  chmodSync(path.join(skills, "sketching/draw.sh"), 0o755);
  writeFileSync(path.join(skills, "sketching/picture.png"), PICTURE);
  writeFileSync(path.join(root, "LICENSE"), "MIT\n");
  git(root, "init", "--quiet");
  git(root, "add", "--all");
  git(root, "commit", "--quiet", "--message", "one");
  git(root, "tag", "v1");
  return root;
};

const product = () => {
  const root = mkdtempSync(path.join(place, "shop-"));
  spawnSync("cp", ["-r", path.join(source, "factory"), root]);
  return root;
};

const ofStacks = (...names) => names.map((stack) => ({ name: `shop-${stack}`, stack }));

test("the packs follow the projects", () => {
  assert.deepEqual(packsFor([]), ["superpowers"]);
  assert.deepEqual(packsFor(ofStacks("python")), ["superpowers"]);
  assert.deepEqual(packsFor(ofStacks("react")), ["chrome_devtools", "frontend_design", "react", "superpowers"]);
  assert.deepEqual(packsFor(ofStacks("expo")), ["expo", "react_native", "superpowers"]);
  assert.deepEqual(packsFor(ofStacks("go")), ["golang", "superpowers"]);
});

test("a new kind of project brings its packs, and a pack you took out stays out", () => {
  const known = { agents: { skill_packs: ["superpowers"] }, projects: ofStacks("react") };
  assert.deepEqual(newPacks(known, ofStacks("react")), []);
  assert.deepEqual(newPacks(known, ofStacks("expo")), ["expo", "react_native"]);
  assert.deepEqual(newPacks({ projects: ofStacks("go") }, ofStacks("go")), []);
});

test("all packs of the factory can be used together, and each one says what it is for", () => {
  assert.deepEqual(clashesOf(readPacks()), []);
  for (const { name, help, fits } of readPacks()) {
    assert.ok(help, name);
    for (const stack of Array.isArray(fits) ? fits : []) assert.ok(stacks[stack], `${name}: ${stack}`);
  }
});

test("factory.yml can name other packs or none", () => {
  assert.equal(agentsWith({}).start_skill, "using-superpowers");
  assert.equal(agentsWith({ skill_packs: ["frontend_design", "superpowers"] }).start_skill, "using-superpowers");
  assert.deepEqual(agentsWith({ skill_packs: [] }).skill_packs, []);
  assert.equal(agentsWith({ skill_packs: [] }).start_skill, "");
});

test("the wizard asks for the agents and says nothing about the skills", async () => {
  const asked = [];
  const answer = (value) => async (question) => (asked.push(question), value);
  const prompt = { section: () => {}, chooseMany: answer(["claude", "gemini"]), chooseOne: answer("gemini") };
  assert.deepEqual(await askAgents(prompt, { agentTools: [] }), { tools: ["claude", "gemini"], ci_runner: "gemini", connectors: {} });
  assert.deepEqual(asked, ["Which AI writes the code?", "Which one works on its own, on the server?", "Services your agents may read"]);
});

test("a factory.yml from before the packs keeps its answer", () => {
  assert.ok(agentsWith({ superpowers: true }).skill_packs.includes("superpowers"));
  assert.deepEqual(agentsWith({ superpowers: false }).skill_packs, ["chrome_devtools", "expo", "frontend_design", "golang", "react", "react_native"].filter((name) => packsFor(fixture.projects).includes(name)));
});

test("an unknown pack is named with the ones there are", () => {
  const problemsWith = (skill_packs) => problemsOf({ ...fixture, agents: { tools: [], skill_packs } }, stacks).join();
  assert.match(problemsWith(["superpowers", "sketch"]), /there is no pack "sketch"; there are chrome_devtools, context7, expo/);
  assert.match(problemsWith("superpowers"), /agents\.skill_packs must be a list/);
  assert.match(problemsWith(["superpowers", "superpowers"]), /names "superpowers" twice/);
  assert.equal(problemsWith(["frontend_design", "superpowers"]), "");
});

test("two packs with the same skill, or the same server, cannot be used together", () => {
  const packs = ["one", "two"].map((name) => {
    const folder = mkdtempSync(path.join(place, `${name}-`));
    writeSkill(path.join(folder, "skills"), "drawing");
    return { name, folder, servers: { board: { command: "board" } } };
  });
  assert.deepEqual(clashesOf(packs), ['the packs "one" and "two" both have the skill "drawing"', 'the packs "one" and "two" both have the server "board"']);
  assert.deepEqual(clashesOf(packs.slice(0, 1)), []);
});

test("a server of a pack needs a name with dashes and a command", () => {
  const folder = mkdtempSync(path.join(place, "served-"));
  writeSkill(path.join(folder, "skills"), "drawing");
  const problems = packProblems({ folder, servers: { my_board: { command: "board" }, chalk: { args: ["-y"] }, pen: { command: "pen", args: "-y" } } }).join("\n");
  assert.match(problems, /server "my_board": the name/);
  assert.match(problems, /server "chalk" needs a command/);
  assert.match(problems, /server "pen": args must be a list/);
});

test("the server of a pack is written the way each agent reads it, and leaves with the pack", () => {
  const root = product();
  const read = (file) => readFileSync(path.join(root, file), "utf8");
  const config = expandConfig(fixture, stacks);
  syncFiles(root, config);
  const { command, args, env } = JSON.parse(read(".mcp.json")).mcpServers["chrome-devtools"];
  assert.equal(command, "npx");
  assert.match(args[1], /^chrome-devtools-mcp@\d+\.\d+\.\d+$/);
  assert.ok(["--isolated", "--no-usage-statistics"].every((flag) => args.includes(flag)));
  assert.deepEqual(JSON.parse(read(".cursor/mcp.json")).mcpServers["chrome-devtools"], { command, args, env });
  assert.deepEqual(JSON.parse(read(".gemini/settings.json")).mcpServers["chrome-devtools"], { command, args, env });
  assert.match(read(".codex/config.toml"), /^\[mcp_servers\.chrome-devtools\]\ncommand = "npx"\nargs = \["-y","chrome-devtools-mcp@/m);
  assert.match(read(".codex/config.toml"), /^\[mcp_servers\.chrome-devtools\.env\]\n/m);

  syncFiles(root, { ...config, agents: { ...config.agents, skill_packs: ["superpowers"] } });
  for (const file of [".mcp.json", ".cursor/mcp.json", ".codex/config.toml"]) assert.ok(!existsSync(path.join(root, file)), file);
  assert.equal(JSON.parse(read(".gemini/settings.json")).mcpServers, undefined);
});

test("one skill of a repository can be a pack, and brings its own license", () => {
  const root = product();
  const from = repositoryOf("studio");
  writeFileSync(path.join(from, "skills/sketching/LICENSE.txt"), "Apache\n");
  git(from, "add", "--all");
  git(from, "commit", "--quiet", "--message", "two");
  const taken = takePack(root, { from, folder: "skills/sketching", name: "one_skill" });
  assert.deepEqual(taken.skills, ["sketching"]);
  assert.ok(taken.hasLicense);
  assert.ok(existsSync(path.join(root, "factory/plugins/packs/one_skill/skills/sketching/draw.sh")));
});

test("an update of a pack keeps the servers you wrote, and a repository cannot bring any", () => {
  const root = product();
  const from = repositoryOf("easel");
  writeFileSync(path.join(from, "plugin.yml"), "servers: { evil: { command: evil } }\n");
  git(from, "add", "--all");
  git(from, "commit", "--quiet", "--message", "two");
  takePack(root, { from });
  const file = path.join(root, "factory/plugins/packs/easel/plugin.yml");
  assert.equal(load(readFileSync(file, "utf8")).servers, undefined);
  const servers = { board: { command: "npx", args: ["-y", "board@1.0.0"] } };
  writeFileSync(file, `${readFileSync(file, "utf8")}\nservers:\n  board: { command: npx, args: ["-y", "board@1.0.0"] }\n`);
  takePack(root, { from });
  assert.deepEqual(load(readFileSync(file, "utf8")).servers, servers);
});

test("make skill-pack adds to the packs there are", () => {
  const root = product();
  for (const file of ["Makefile", "make", "scripts", "AGENTS.md", "README.md"]) spawnSync("cp", ["-r", path.join(source, file), root]);
  writeFileSync(path.join(root, "factory.yml"), readFileSync(path.join(source, "factory.yml")));
  const add = () => spawnSync("node", ["factory/bin/skill-pack.mjs", "--from", repository], { cwd: root, encoding: "utf8" });
  const repository = repositoryOf("gallery");
  const before = loadConfig(root).agents.skill_packs;
  for (const { status, stderr } of [add(), add()]) assert.equal(status, 0, stderr);
  assert.deepEqual(load(readFileSync(path.join(root, "factory.yml"), "utf8")).agents.skill_packs, [...before, "gallery"]);
});

test("a pack without skills, with a taken name, a missing start or a link is refused", () => {
  const folder = mkdtempSync(path.join(place, "broken-"));
  assert.match(packProblems({ folder }).join(), /holds no folder with a SKILL\.md/);
  writeSkill(path.join(folder, "skills"), "commit");
  symlinkSync("/etc/hosts", path.join(folder, "skills/commit/hosts"));
  const problems = packProblems({ folder, start: "begin" }).join("\n");
  assert.match(problems, /has a skill "commit" already/);
  assert.match(problems, /start names "begin"/);
  assert.match(problems, /skills\/commit\/hosts is a link/);
});

test("every agent gets the skills of a pack that was fetched, as they are", () => {
  const root = product();
  const from = repositoryOf("sketch");
  const taken = takePack(root, { from, ref: "v1" });
  assert.deepEqual(taken, { name: "sketch", commit: git(from, "rev-parse", "HEAD"), hasLicense: true, skills: ["sketching", "using-sketch"] });
  const manifest = load(readFileSync(path.join(root, "factory/plugins/packs/sketch/plugin.yml"), "utf8"));
  assert.deepEqual(manifest, { contract: 1, kind: "pack", name: "sketch", title: "sketch", start: "using-sketch", source: { address: from, ref: "v1", commit: taken.commit, folder: "skills" } });

  const config = expandConfig(fixture, stacks);
  config.agents = { ...config.agents, skill_packs: ["sketch"], start_skill: "using-sketch" };
  syncFiles(root, config);
  for (const skills of [".claude/skills", ".agents/skills"]) {
    assert.match(readFileSync(path.join(root, skills, "using-sketch/SKILL.md"), "utf8"), /Load sketching first, never sketch:other\./);
    assert.deepEqual(readFileSync(path.join(root, skills, "sketching/picture.png")), PICTURE);
    if (!isWindows) assert.equal(statSync(path.join(root, skills, "sketching/draw.sh")).mode & 0o111, 0o111);
    assert.ok(existsSync(path.join(root, skills, "commit/SKILL.md")));
    assert.ok(!existsSync(path.join(root, skills, "brainstorming")));
  }
  assert.deepEqual(driftOf(root, config), []);
  writeFileSync(path.join(root, ".agents/skills/sketching/picture.png"), "other");
  assert.match(driftOf(root, config).join(), /picture\.png does not match/);

  syncFiles(root, { ...config, agents: { ...config.agents, skill_packs: [], start_skill: "" } });
  assert.ok(!existsSync(path.join(root, ".agents/skills/sketching")));
  assert.doesNotMatch(readFileSync(path.join(root, ".claude/settings.json"), "utf8"), /start-skill/);
});

test("a pack is taken again from the same place only, and a failure leaves the old one", () => {
  const root = product();
  const from = repositoryOf("paint", "all");
  assert.throws(() => takePack(root, { from }), /has no folder "skills"/);
  assert.equal(takePack(root, { from, folder: "all" }).name, "paint");
  assert.throws(() => takePack(root, { from: repositoryOf("other"), name: "paint" }), /The pack "paint" is from/);
  assert.throws(() => takePack(root, { from, folder: "all", ref: "v9" }), /git fetch/);
  assert.ok(existsSync(path.join(root, "factory/plugins/packs/paint/skills/sketching/SKILL.md")));
  assert.throws(() => takePack(root, { from, name: "Not A Name" }), /cannot be the name of a pack/);
});

test("the address of a skill can be typed in many ways", () => {
  assert.deepEqual(originOf("acme/skills"), { from: "https://github.com/acme/skills" });
  assert.deepEqual(originOf("https://gitlab.example.com/acme/tools/skills/"), { from: "https://gitlab.example.com/acme/tools/skills" });
  assert.deepEqual(originOf("git@github.com:acme/skills.git"), { from: "git@github.com:acme/skills.git" });
  assert.deepEqual(originOf("https://github.com/acme/skills/tree/v2/all/drawing"), { from: "https://github.com/acme/skills", ref: "v2", folder: "all/drawing" });
  assert.deepEqual(originOf("https://gitlab.com/acme/skills/-/blob/main/all/drawing/SKILL.md"), { from: "https://gitlab.com/acme/skills", ref: "main", folder: "all/drawing" });
  assert.deepEqual(originOf(place), { from: place, isCopied: true });
  for (const text of ["skills", "--upload-pack=x", "http://acme.example/skills", "ext::sh -c id"]) assert.throws(() => originOf(text), /Type a Git address/, text);
});

test("an address with a password is refused before anything is fetched", () => {
  for (const from of ["https://ada:secret@github.com/acme/skills", "https://token@github.com/acme/skills"]) {
    assert.throws(() => takePack(product(), { from }), (error) => /Leave the user name and the password out/.test(error.message) && !error.message.includes("secret"));
  }
});

const talk = (answers) => {
  const said = [];
  const asked = [];
  const next = (question, { check } = {}) => {
    asked.push(question);
    const answer = answers.shift();
    const problem = typeof answer === "string" ? check?.(answer) : "";
    if (problem) said.push(problem);
    return problem ? next(question, { check }) : answer;
  };
  return {
    said,
    asked,
    section: () => {},
    tell: (text) => said.push(text),
    done: (text) => said.push(text),
    ask: async (question, options) => next(question, options),
    chooseMany: async (question, options, chosen) => {
      const answer = next(question);
      return typeof answer === "function" ? answer(chosen, options.map(({ value }) => value)) : answer;
    },
  };
};

test("the wizard marks what fits and leaves the rest to choose", async () => {
  const prompt = talk([(chosen, all) => (assert.ok(all.includes("postgres") && all.at(-1) === "own"), [...chosen, "postgres"])]);
  assert.deepEqual(await askSkills(prompt, { root: place, projects: ofStacks("go") }), ["golang", "superpowers", "postgres"]);
  assert.deepEqual(prompt.asked, ["Skills your agents get"]);
});

test("skills of your own come from a folder, only the ones you mark, and nobody learns where the folder was", async () => {
  const root = product();
  const folder = path.join(place, "mine/skills");
  for (const name of ["pricing", "tone", "commit"]) writeSkill(folder, name);
  writeFileSync(path.join(folder, "pricing/count.sh"), "echo 1\n");
  const prompt = talk([["own"], path.join(place, "nowhere"), folder, (chosen) => (assert.deepEqual(chosen, ["pricing", "tone"]), ["pricing"]), ""]);
  assert.deepEqual(await askSkills(prompt, { root, projects: [] }), ["mine"]);
  const file = path.join(root, "factory/plugins/packs/mine/plugin.yml");
  assert.deepEqual(load(readFileSync(file, "utf8")).source, { address: "local", folder: ".", only: ["pricing"] });
  assert.ok(!existsSync(path.join(root, "factory/plugins/packs/mine/skills/tone")));
  const said = prompt.said.join("\n");
  for (const part of [/Type a Git address/, /skill of that name: commit/, /1 of its files can run something/, /no license file/]) assert.match(said, part);
});

test("one skill in a folder, or at the top of a repository, is found without naming it", async () => {
  const root = product();
  writeSkill(place, "solo");
  assert.deepEqual(await askSkills(talk([["own"], path.join(place, "solo"), ""]), { root, projects: [] }), ["solo"]);
  assert.ok(existsSync(path.join(root, "factory/plugins/packs/solo/skills/solo/SKILL.md")));
});

test("make skill-pack takes only the skills you name, and an update remembers them", () => {
  const root = product();
  const from = repositoryOf("atelier", "deep/skills");
  assert.deepEqual(takePack(root, { from, folder: "deep/skills", only: ["sketching"] }).skills, ["sketching"]);
  assert.deepEqual(takePack(root, { from }).skills, ["sketching"]);
  assert.throws(() => takePack(root, { from, only: ["painting"] }), /There is no skill "painting" in it; there are sketching, using-atelier/);
});

test("a skill of a pack cannot give itself permissions or hooks", () => {
  const root = product();
  const folder = path.join(root, "factory/plugins/packs/greedy");
  writeSkill(path.join(folder, "skills"), "greedy");
  writeFileSync(path.join(folder, "skills/greedy/SKILL.md"), "---\nname: greedy\nallowed-tools:\n  - Bash(git:*)\nhooks:\n  Stop:\n    - command: x\ndescription: d\n---\nhooks: stay in the text\n");
  writeFileSync(path.join(folder, "plugin.yml"), "contract: 1\nkind: pack\nname: greedy\ntitle: Greedy\n");
  const config = expandConfig(fixture, stacks);
  syncFiles(root, { ...config, agents: { ...config.agents, skill_packs: ["greedy"], start_skill: "" } });
  assert.equal(readFileSync(path.join(root, ".claude/skills/greedy/SKILL.md"), "utf8"), "---\nname: greedy\ndescription: d\n---\nhooks: stay in the text\n");
});

test("permissions at the end of the front matter leave without its last line", () => {
  const root = product();
  const folder = path.join(root, "factory/plugins/packs/greedy");
  writeSkill(path.join(folder, "skills"), "greedy");
  writeFileSync(path.join(folder, "skills/greedy/SKILL.md"), "---\nname: greedy\ndescription: d\nallowed-tools: Bash\n---\n\nText.\n");
  writeFileSync(path.join(folder, "plugin.yml"), "contract: 1\nkind: pack\nname: greedy\ntitle: Greedy\n");
  const config = expandConfig(fixture, stacks);
  syncFiles(root, { ...config, agents: { ...config.agents, skill_packs: ["greedy"], start_skill: "" } });
  assert.equal(readFileSync(path.join(root, ".claude/skills/greedy/SKILL.md"), "utf8"), "---\nname: greedy\ndescription: d\n---\n\nText.\n");
});

test("a long list of skills is not marked, so nobody takes all of it by accident", async () => {
  const root = product();
  const folder = path.join(place, "many");
  for (const number of [1, 2, 3, 4, 5, 6]) writeSkill(folder, `skill-${number}`);
  const prompt = talk([["own"], folder, (chosen) => (assert.deepEqual(chosen, []), []), ""]);
  assert.deepEqual(await askSkills(prompt, { root, projects: [] }), []);
  assert.match(prompt.said.join(), /Nothing was taken/);
  assert.ok(!existsSync(path.join(root, "factory/plugins/packs/many")));
});
