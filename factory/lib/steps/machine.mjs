import { AGENTS } from "../plugins.mjs";
import { probe } from "../probe.mjs";
import { done, listOf, missing, optional } from "./state.mjs";

const GROUP = "This computer";
const NEEDED = new Set(["gh", "kubectl"]);
const NOT_A_TOOL = new Set(["hooks"]);

const brew = (...names) => [["brew", ["install", ...names]]];
const cask = (name) => ["brew", ["install", "--cask", name]];
const apt = (...names) => [["sudo", ["apt-get", "install", "-y", ...names]]];
const winget = (id) => [["winget", ["install", "--exact", "--id", id]]];
const npm = (name) => [["npm", ["install", "--global", name]]];

const installersFor = ({ java, python }) => ({
  brew: {
    git: brew("git"), make: brew("make"), jq: brew("jq"), gh: brew("gh"), gitleaks: brew("gitleaks"), go: brew("go"), curl: brew("curl"),
    kubectl: brew("kubernetes-cli"), docker: [cask("docker-desktop")], mvn: brew("maven"), java: [cask(`temurin@${java}`)], python3: brew(`python@${python}`),
  },
  "apt-get": { git: apt("git"), make: apt("make"), jq: apt("jq"), gh: apt("gh"), curl: apt("curl"), docker: apt("docker.io"), mvn: apt("maven"), java: apt(`openjdk-${java}-jdk-headless`), python3: apt("python3", "python3-venv") },
  winget: {
    git: winget("Git.Git"), make: winget("ezwinports.make"), jq: winget("jqlang.jq"), node: winget("OpenJS.NodeJS.LTS"), gh: winget("GitHub.cli"), gitleaks: winget("Gitleaks.Gitleaks"), go: winget("GoLang.Go"),
    kubectl: winget("Kubernetes.kubectl"), docker: winget("Docker.DockerDesktop"), java: winget(`EclipseAdoptium.Temurin.${java}.JDK`), python3: winget(`Python.Python.${python}`),
  },
  npm: Object.fromEntries(AGENTS.filter((agent) => agent.npm).map((agent) => [agent.command, npm(agent.npm)])),
});

const installerOf = async (tool, toolchains) => {
  for (const [manager, commands] of Object.entries(installersFor(toolchains))) {
    if (commands[tool] && (await probe(manager, ["--version"])).ok) return commands[tool];
  }
  return [];
};

const install = ({ id, text, fix }, toolchains) => async ({ prompt, run }) => {
  prompt.tell(`\n${text}\n  ${fix}\n`);
  const commands = await installerOf(id, toolchains);
  if (commands.length === 0) return prompt.tell("Install it as described above, then come back: this list looks again.");
  const spoken = commands.map(([command, args]) => [command, ...args].join(" ")).join(" && ");
  if (!(await prompt.confirm(`Run ${spoken}?`))) return undefined;
  if (!commands.every(([command, args]) => run(command, args))) throw new Error("The installation did not finish.");
  return prompt.tell("\nInstalled.");
};

const toolSteps = (facts) => {
  const tools = facts.tools.filter(({ id }) => !NOT_A_TOOL.has(id));
  const present = tools.filter(({ state }) => state === "ok");
  return [
    { id: "tools", group: GROUP, title: "Tools found", status: () => done(listOf(present.map(({ text }) => text.split(",")[0]), 6)), run: async ({ prompt }) => prompt.say(present.map(({ text }) => `  ${text}`).join("\n")) },
    ...tools
      .filter(({ state }) => state !== "ok")
      .map((tool) => ({
        id: `tool-${tool.id}`,
        group: GROUP,
        title: `Install ${tool.id}`,
        status: () => (tool.state === "fail" || NEEDED.has(tool.id) ? missing(tool.text) : optional(tool.text)),
        run: install(tool, facts.raw.ci.toolchains),
      })),
  ];
};

const dependencyStep = ({ uninstalled, git }) => ({
  id: "dependencies",
  group: GROUP,
  title: "Dependencies and git hooks",
  isAutomatic: true,
  status: () => {
    if (uninstalled.length > 0) return missing(`${listOf(uninstalled)} not installed`);
    return git.hasHooks ? done("installed") : missing("the git hooks are off");
  },
  run: async ({ prompt, run }) => {
    prompt.tell("make install downloads what every project needs and turns on the git hooks. It can take a few minutes.\n");
    if (!run("make", ["install"])) throw new Error("make install stopped. Look at the lines above; a missing tool is the usual reason.");
  },
});

export const machineSteps = (facts) => [...toolSteps(facts), ...(facts.isCreated ? [dependencyStep(facts)] : [])];
