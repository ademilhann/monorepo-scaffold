import { spawn, spawnSync } from "node:child_process";

const EVERYTHING = "";
const SAFE = /^[\w@:/.~,+?=&%-]*$/;
const HELP_LINE = /^\s+([\w-]+)\s{2,}(.+)$/;
const ANSI = /\x1b\[[0-9;]*m/g;
const IN_ONE_PROJECT = "project";
const SEND = "send";
const STARTED_ELSEWHERE = ["help", "dev"];
const FAILED = "It did not finish. The lines above say why.";

const named = (list) => list.map(({ name }) => ({ value: name, label: name }));
const servedBy = ({ units }) => units.filter(({ provider }) => provider && provider !== "none");
const unitQuestion = (units, question, more) => ({ name: "UNIT", question, options: named(units), ...more });

export const ELSEWHERE = {
  help: "this page",
  init: "the overview",
  "init-doctor": "the overview",
  apply: "the overview",
  "add-project": "the overview",
  settings: "the settings",
  ready: "before the panel opens",
  panel: "the panel itself",
};

export const commandsOf = (config) => [
  {
    id: "dev",
    group: "See it run",
    title: "Start your product",
    about: "Runs it on this computer only, so you can click through it. It goes on until you stop it.",
    isProgram: true,
    asks: [{ name: "WHAT", isInTarget: true, question: "What should start?", options: [{ value: EVERYTHING, label: "Everything" }, ...named(config.units)], help: "The lines that follow show the address to open. A phone app shows its code to scan only in a terminal." }],
    target: ({ WHAT }) => (WHAT ? `dev-${WHAT}` : "dev"),
  },
  {
    id: "try",
    group: "See it run",
    title: "Take a quick look",
    about: "Starts one part, opens it, says what it saw and stops it again.",
    asks: [unitQuestion(config.units, "Which part?", { isInTarget: true }), { name: "OPEN", question: "Which page of it?", usual: "", help: "The end of its address, like /about. Empty opens the first page, or the one that says a server is well." }],
    target: ({ UNIT }) => `try-${UNIT}`,
  },
  { id: SEND, group: "Save and send", title: "Send my changes", about: "Puts everything you changed into the history of the product and sends it to your Git host. When the main branch is protected, it opens a pull request for you." },
  { id: "latest", group: "Save and send", title: "Get the newest version", about: "After a pull request was merged, or when others worked on the product: brings the main branch of your Git host to this computer." },
  { id: "review", group: "Save and send", title: "Let the AI read my changes", about: "The coding agent reads what is different from the main branch and says what it would worry about. It changes nothing.", asks: [{ name: "RANGE", question: "Which changes?", usual: `origin/${config.repository.default_branch}...HEAD`, help: "The usual answer is everything that is not on the main branch yet." }] },
  { id: "secret-scan", group: "Save and send", title: "Look for passwords", about: "Searches what is ready to be saved for passwords and keys that must stay with you. Every save does this too." },
  { id: "check", group: "Check it", title: "Check everything", about: "The same checks a change has to pass on the server. It can take some minutes." },
  { id: "test", group: "Check it", title: "Run every test", about: "Tests use the product and compare what happens with what should happen." },
  { id: IN_ONE_PROJECT, group: "Check it", title: "One command of one project", about: "Everything a single project can do: its tests, its build, a look for known holes and more." },
  { id: "doctor", group: "This computer", title: "Is everything installed?", about: "Lists the programs your product needs, which ones are missing and how to get them." },
  { id: "install", group: "This computer", title: "Fetch the building blocks", about: "Downloads the code of others that your projects use. Needed once, and after an update." },
  { id: "install-hooks", group: "This computer", title: "Turn on the check before saving", about: "From then on, git looks for passwords and broken rules before every commit." },
  { id: "env", group: "This computer", title: "Create the files for keys", about: "Makes the files that hold the keys and addresses of this computer. They never leave it, and what you wrote there stays." },
  {
    id: "env-check",
    group: "This computer",
    title: "Which keys are missing?",
    about: "Shows which of those values are still empty, never the values themselves.",
    asks: [{ name: "ENV_FILE", question: "Which ones?", options: [{ value: "local", label: "To run it on this computer" }, { value: "deploy", label: "To release it from this computer" }] }],
  },
  { id: "plan", group: "The factory", title: "What is still to do?", about: "Compares factory.yml with what is really there, here and online. It changes nothing." },
  { id: "agent-runs", group: "The factory", title: "What did the AI do, and what did it cost?", about: "The work of the agents on the server in one month.", asks: [{ name: "MONTH", question: "Which month?", usual: "", help: "Like 2026-12. Empty is this month." }] },
  {
    id: "skill-pack",
    group: "The factory",
    title: "Bring skills from the web",
    about: "Copies skills from a public repository into yours, so that every agent follows them.",
    asks: [
      { name: "FROM", question: "Address of the repository", isNeeded: true, help: "Like https://github.com/owner/name. Your agents will follow these texts, so take them only from people you trust." },
      { name: "TAG", question: "Version", usual: "", help: "A tag or a commit. Empty takes the newest." },
      { name: "SKILLS", question: "Folder with the skills", usual: "skills", help: "Most repositories keep them in a folder named skills." },
      { name: "ONLY", question: "Only these", usual: "", help: "Names separated by commas. Empty takes all." },
      { name: "PACK", question: "Name of the pack", usual: "", help: "Empty takes the name of the repository." },
    ],
  },
  { id: "factory-update", group: "The factory", title: "Get the newest factory", about: "Brings improvements of the scaffold on a branch of its own. What you changed stays yours, and nothing is saved before you look." },
  { id: "factory-check", group: "The factory", title: "Do all files match factory.yml?", about: "Names every generated file that somebody changed by hand." },
  { id: "factory-sync", group: "The factory", title: "Write the generated files again", about: "Does what Save does here. Needed only after you changed factory.yml or the folder factory in another program." },
  { id: "doc-links", group: "The factory", title: "Link the documents", about: "Writes the links to the page before and after into every document." },
  { id: "factory-test", group: "The factory", title: "Test the factory", about: "For people who change the factory itself. It takes about a minute or two." },
  {
    id: "k8s-bootstrap",
    group: "The factory",
    title: "Prepare the cluster",
    about: "Creates the place for your product in every Kubernetes cluster and the key it fetches images with. Needed once for each cluster.",
    isOffered: ({ targets }) => Object.values(targets).some(({ provider }) => provider === "kubernetes"),
  },
  {
    id: "deploy",
    group: "Release by hand",
    title: "Release one part from this computer",
    about: "For the day your Git host is down. The normal way is to approve a pull request.",
    asks: [unitQuestion(servedBy(config), "What do you want to release?"), { name: "BUMP", question: "How big is the change?", options: [{ value: "patch", label: "A repair" }, { value: "minor", label: "Something new" }, { value: "major", label: "Something that breaks what others use" }] }],
    warning: ({ UNIT }) => `This changes what your users see. Release ${UNIT} now?`,
    given: { YES: "1" },
  },
  {
    id: "undo",
    group: "Release by hand",
    title: "Take the last release back",
    about: "Puts the version before the current one online again.",
    asks: [unitQuestion(servedBy(config), "What do you want to take back?")],
    warning: ({ UNIT }) => `This changes what your users see. Take the last release of ${UNIT} back now?`,
  },
].filter(({ asks = [], isOffered = () => true }) => isOffered(config) && asks.every(({ options }) => !options || options.length > 0));

const answerTo = (prompt, { question, options, usual = "", help, isNeeded }) => {
  if (options) return options.length === 1 ? options[0].value : prompt.chooseOne(question, options, options[0].value, { help });
  return prompt.ask(question, {
    fallback: usual,
    help,
    check: (text) => {
      if (isNeeded && !text) return "This one is needed.";
      return SAFE.test(text) ? "" : "Letters, digits and the signs of an address, without spaces.";
    },
  });
};

const answersFor = async (prompt, asks = []) => {
  const answers = {};
  for (const ask of asks) answers[ask.name] = await answerTo(prompt, ask);
  return answers;
};

export const runMake = (root, args) =>
  new Promise((resolve, reject) => {
    const child = spawn("make", args, { cwd: root, stdio: ["ignore", "inherit", "inherit"] });
    child.on("error", reject);
    child.on("close", (status) => resolve(status === 0));
  });

const targetsOf = (root, { path }) => {
  const { stdout = "" } = spawnSync("make", ["-C", path, "help"], { cwd: root, encoding: "utf8" });
  return stdout
    .replace(ANSI, "")
    .split("\n")
    .flatMap((line) => HELP_LINE.exec(line)?.slice(1, 3).map((part) => part.trim()) ?? [])
    .reduce((pairs, part, index, all) => (index % 2 === 0 ? [...pairs, { value: part, label: part, help: all[index + 1] }] : pairs), [])
    .filter(({ value }) => !STARTED_ELSEWHERE.includes(value));
};

const runInProject = async ({ root, prompt, config, make }) => {
  const name = await answerTo(prompt, { question: "Which project?", options: named(config.projects) });
  const project = config.projects.find((candidate) => candidate.name === name);
  const target = await prompt.chooseOne("What should it do?", targetsOf(root, project), undefined);
  return make(root, ["-C", project.path, target]);
};

const runTarget = async ({ root, prompt, make }, { id, asks = [], target = () => id, warning, given = {} }) => {
  const answers = await answersFor(prompt, asks);
  if (warning && !(await prompt.confirm(warning(answers), false))) return undefined;
  const isValue = (name) => !asks.some((ask) => ask.name === name && ask.isInTarget);
  const values = Object.entries({ ...answers, ...given }).filter(([name, value]) => value !== "" && isValue(name));
  return make(root, [target(answers), ...values.map(([name, value]) => `${name}=${value}`)]);
};

export const runCommand = async (id, { root, prompt, config, send, make = runMake }) => {
  const command = commandsOf(config).find((candidate) => candidate.id === id);
  if (!command) throw new Error(`There is no command "${id}".`);
  if (id === SEND) return send();
  const isDone = await (id === IN_ONE_PROJECT ? runInProject({ root, prompt, config, make }) : runTarget({ root, prompt, make }, command));
  if (isDone === undefined) return { isDone: true, text: "Nothing was changed." };
  return { isDone, text: isDone ? "" : FAILED };
};
