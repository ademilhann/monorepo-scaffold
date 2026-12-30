const YES_NO = "on or off";
const ANY_TEXT = "any text";
const PATTERNS = "file patterns, one on each line; * stands for anything, also across folders";
const IN_THE_TEXT = "Change it in the text of factory.yml.";
export const IN_THE_STEPS = "Change it in the overview, where the set-up steps are.";
const BY_ITSELF = "The factory changes it by itself.";
const NEVER = "It cannot change once the product exists.";
const LOGIN = "user names of your Git host";

export const GUIDE = {
  version: { title: "Version of this file", about: "Which edition of the rules this file is written for. The factory raises it itself.", values: "1", where: BY_ITSELF },

  "product.name": { title: "Short name", about: "Folders, images and projects start with it. It is part of every project.", values: "lower case letters, digits and dashes", where: NEVER },
  "product.title": { title: "Name of the product", about: "The name people read on the pages and in the README.", values: ANY_TEXT },
  "product.description": { title: "What it does, in one sentence", about: "The coding agents read it to understand what they work on. It also opens the README.", values: `${ANY_TEXT}, or empty` },
  "product.package": { title: "Package name", about: "Your web address, backwards. Names inside the code start with it, and app stores know a mobile app by it.", values: "at least two parts, like com.acme", where: NEVER },

  "repository.host": { title: "Where the code is kept", about: "The website that keeps the code, runs the checks and starts the release.", values: "one of the Git hosts the factory knows", where: IN_THE_STEPS },
  "repository.address": { title: "Address of your own Git server", about: "Only when your company runs a server of its own. Empty means the public website.", values: "an address starting with https://, or empty", where: IN_THE_STEPS },
  "repository.owner": { title: "Owner of the repository", about: "The user or organization the code belongs to: the first part of its address.", values: "a user or organization name", where: IN_THE_STEPS },
  "repository.name": { title: "Name of the repository", about: "The last part of its address.", values: "the name as your Git host shows it", where: IN_THE_STEPS },
  "repository.default_branch": { title: "Main branch", about: "The line of the code that counts as the released truth. Changes reach it only through a pull request.", values: "the name of a branch", usual: "main" },
  "repository.approvers": { title: "Who may release", about: "A release starts only when one of these people presses Approve or Merge. Empty means the owner of the repository.", values: `${LOGIN}, separated by commas` },

  "agents.tools": { title: "AI tools you use", about: "The coding agents that write the code. Each one gets its files when you mark it, and loses them when you take the mark away." },
  "agents.ci_runner": { title: "AI that works on its own, on the server", about: "It repairs red checks, takes on tasks and writes summaries while nobody watches. It needs a key and uses your plan or credit." },
  "agents.bot_login": { title: "Name of the release bot", about: "The account that opens the pull requests of your agents, so that you can approve them. The set-up fills it in.", values: "the name without [bot], or empty" },
  "agents.skill_packs": { title: "Skills from others", about: "Know-how other people keep up to date, given to every agent. More skills make an agent better informed, but also slower to start." },
  "agents.models.*": { title: "Model", about: "How clever and how expensive the AI is. Empty takes the usual one of the tool.", values: "the exact name of a model, or empty" },
  "agents.servers": { title: "Model servers of your own", about: "For AI models that run on your own computers instead of at a provider.", values: "a name, and under it provider and address", where: IN_THE_TEXT },
  "agents.servers.*": { title: "A model server of your own", about: "Its kind, its address and, if you know it, how much text it reads at once.", values: "provider, address and context" },
  "agents.jobs": { title: "Who does which job on the server", about: "Another tool or model for a single job: implement, repair, explain, retro, digest, security_review or review.", values: "a job, and under it tool, server, model, hard_model or max_usd", where: IN_THE_TEXT },
  "agents.jobs.*": { title: "One job on the server", about: "tool and model say who does it, hard_model who takes over at the second try, max_usd when it stops.", values: "tool, server, model, hard_model, max_usd" },
  "agents.jobs.*.max_usd": { title: "Most one run may cost", about: "The agent stops when a single run has cost this much. Not every tool can stop by itself.", usual: 10 },
  "agents.monthly_usd": { title: "Most a month may cost", about: "No agent starts on the server any more once the month has cost this much. Empty means no limit." },
  "agents.prices": { title: "Prices of models", about: "Needed only for tools that report how much they read and wrote, but not what it cost.", values: "a model, and under it input and output in US dollars for a million tokens", where: IN_THE_TEXT },
  "agents.prices.*": { title: "Price of a model", about: "What a million tokens cost, read and written.", values: "input and output, in US dollars" },
  "agents.roles.*.enabled": { title: "On", about: "Whether this agent is on the team. Turned off, its step is skipped everywhere.", values: YES_NO, usual: true },
  "agents.roles.*.tool": { title: "Tool", about: "Let another AI tool do this part, so that other eyes look at the change." },
  "agents.roles.*.server": { title: "Model server", about: "The agent uses a model on a server of your own.", values: "a name under agents.servers" },
  "agents.roles.*.model": { title: "Model", about: "Another model for this agent. It needs a tool of its own next to it.", values: "the exact name of a model, or empty" },
  "agents.roles.*": { title: "One agent of the team", about: "Turn it on or off, or give it a tool and a model of its own.", values: "enabled, tool, server, model" },
  "agents.connectors": { title: "Services the agents reach", about: "Which agent may look things up where. An agent that is not named reaches nothing.", values: "a service, and under it who may read or write" },
  "agents.connectors.*.*": { title: "Access", about: "What this agent may do in this service. Everybody signs in with their own account, and an agent on the server reaches nothing." },
  "agents.history_days": { title: "Keep conversations for", about: "How long the conversations with an agent stay on each computer, so that you can still ask why something was built. Older ones are deleted.", usual: 180 },

  "registry.provider": { title: "Where the images are stored", about: "A release packs each part of the product into an image. Your servers fetch it from here.", values: "one of the stores the factory knows", where: IN_THE_STEPS },
  "registry.image_prefix": { title: "First part of an image name", about: "Everything before the name of the image. The store of your Git host knows it itself, so it stays empty.", values: "like registry.example.com/shop, or empty", where: IN_THE_STEPS },

  targets: { title: "Places where the product runs", about: "A name you choose, and under it where that is.", values: "a name, and under it provider and what the provider needs", where: IN_THE_STEPS },
  "targets.*": { title: "A place where the product runs", about: "provider says who runs it; the other lines are what that provider needs.", values: "provider and its keys" },
  projects: { title: "The parts of your product", about: "One entry for each part: a server, pages, a mobile app. Add one with Add a project.", values: "name, stack, path, target, url and apps", where: IN_THE_TEXT },
  "projects.*": { title: "One part of your product", about: "stack says what it is made of, path where its code lies, target where it runs and url where people open it.", values: "name, stack, path, target, url, apps, model, database" },
  "projects.*.target": { title: "Runs on", about: "The place this part goes to after a release. none: it is built and tested, but not put online." },
  "projects.*.url": { title: "Public address", about: "Where people open it. The factory looks here after a release and takes the release back when nothing answers.", values: "an address starting with https://, or empty" },

  ci: { title: "Rules of the factory", about: "Everything below says how a change is checked, released and watched. The usual values fit most products." },

  "ci.runners.default": { title: "Computer for heavy work", about: "The kind of computer your Git host starts for builds and tests.", values: "a label your Git host knows", usual: "ubuntu-latest" },
  "ci.runners.small": { title: "Computer for light work", about: "A cheaper one for short jobs, like a label or a comment.", values: "a label your Git host knows", usual: "ubuntu-slim" },
  "ci.toolchains.java": { title: "Version of Java", about: "The version the checks install.", values: "a version number", usual: "25" },
  "ci.toolchains.java_distribution": { title: "Maker of Java", about: "Java comes from several makers. All of them work.", values: "temurin, zulu, corretto and others", usual: "temurin" },
  "ci.toolchains.python": { title: "Version of Python", about: "The version the checks install.", values: "a version number", usual: "3.13" },
  "ci.toolchains.node_version_file": { title: "File with the version of Node.js", about: "The checks read the version of Node.js from this file.", values: "the name of a file", usual: ".nvmrc" },

  "ci.commits.types": { title: "Kinds of change", about: "The first word of every commit message. feat raises the middle number of a version, fix the last one.", values: "words, separated by commas" },
  "ci.commits.extra_scopes": { title: "Other areas a change may name", about: "A commit message names the part it changes. Every project is one already; these come on top.", values: "words, separated by commas" },
  "ci.commits.max_subject_length": { title: "Longest first line of a commit message", about: "Short lines stay readable in every list.", usual: 72 },

  "ci.branches.agent_prefixes": { title: "Branches agents may use", about: "An agent may push only to branches whose name starts like this. The name of every tool in use is added by itself.", values: "beginnings that end with /, separated by commas" },
  "ci.branches.request_prefix": { title: "Branches of business requests", about: "Changes your colleagues asked for in the chat arrive on branches that start like this. They may only change product code.", values: "the beginning of a branch name", usual: "agent/request-" },
  "ci.branches.release_prefix": { title: "Branches of releases", about: "Each released part has a branch of its own that starts like this.", values: "the beginning of a branch name", usual: "release-" },
  "ci.branches.allowed_pattern": { title: "Allowed branch names", about: "A pull request from a branch with another name is refused. {agents} stands for the branches agents may use.", values: "a regular expression" },

  "ci.labels.agent_ready": { title: "Label that hands a task to an agent", about: "Put it on an issue and the agent on the server starts to work.", values: "the text of a label", usual: "agent-ready" },
  "ci.labels.risk_high": { title: "Label for a risky change", about: "The factory puts it on a pull request that touches something critical.", values: "the text of a label", usual: "risk:high" },
  "ci.labels.risk_low": { title: "Label for a harmless change", about: "The factory puts it on every other pull request.", values: "the text of a label", usual: "risk:low" },
  "ci.labels.skip_tests": { title: "Label that skips the tests", about: "For a change that no test can judge. The approver has to agree to it.", values: "the text of a label", usual: "skip-tests" },
  "ci.labels.release_auto": { title: "Label of a running release", about: "Shows that the factory is releasing this pull request.", values: "the text of a label", usual: "release:auto" },
  "ci.labels.release_refused": { title: "Label of a refused release", about: "Shows that something was missing. The comment says what.", values: "the text of a label", usual: "release:refused" },
  "ci.labels.release_lock": { title: "Label that holds back releases", about: "After a release was taken back, an issue with this label stops the next one until somebody has found the cause.", values: "the text of a label", usual: "release-lock" },

  "ci.pull_requests.prepare_timeout_minutes": { title: "Stop the preparation after", about: "The first look at a pull request ends after this time, even when it hangs.", usual: 8 },
  "ci.pull_requests.check_timeout_minutes": { title: "Stop the checks after", about: "The checks of one project end after this time, even when they hang.", usual: 45 },
  "ci.pull_requests.full_tests_on": { title: "Run the long tests before a merge", about: "The long tests use the product like a person would. They take longer, so they usually run only for risky changes.", usual: "high", options: { high: "For risky changes", never: "Never before a merge" } },
  "ci.steps": { title: "What happens to a pull request", about: "Take a mark away and the step is gone. The secret scan, the tests and the approval of a person are always there." },

  "ci.risk.critical": { title: "Files that make a change risky", about: "A change to one of these gets the label for risk and the long tests. The files of the Git host and of the agents count too.", values: PATTERNS },
  "ci.risk.gates": { title: "Files that decide what is checked", about: "They make a change risky even when they look like tests.", values: PATTERNS },
  "ci.risk.tests": { title: "Files that are tests", about: "A change to these alone is never risky.", values: PATTERNS },

  "ci.flows.project": { title: "Project with tests across projects", about: "Tests that click through several projects at once live in one of them. Empty means there are none.", values: "the name of a project, or empty" },
  "ci.flows.target": { title: "Command that runs them", about: "The make target of that project that starts everything and uses it in a browser.", values: "the name of a make target", usual: "test-e2e-flows" },
  "ci.flows.timeout_minutes": { title: "Stop them after", about: "They end after this time, even when they hang.", usual: 15 },
  "ci.flows.paths": { title: "Files that start them", about: "They run when a risky change touches one of these.", values: PATTERNS },
  "ci.flows.no_behaviour": { title: "Files that never start them", about: "Texts and pictures do not change what the product does.", values: PATTERNS },

  "ci.release.manual_steps_heading": { title: "Heading of what only a person can do", about: "A pull request lists such steps under this heading. A release waits until every box there is ticked.", values: ANY_TEXT, usual: "Manual steps" },
  "ci.release.required_checks": { title: "Checks a release needs", about: "Every one of these has to be green. One that never ran counts as missing.", values: "names of checks, separated by commas" },
  "ci.release.exempt_authors": { title: "Who may leave the list of steps out", about: "Pull requests of these accounts need no heading for manual steps.", values: `${LOGIN}, separated by commas` },
  "ci.release.check_wait_attempts": { title: "Look for the checks", about: "You approved before the checks were done? The release looks this many times before it waits for the next round.", unit: "times", usual: 20 },
  "ci.release.check_wait_seconds": { title: "Pause between two looks", about: "How long the release waits before it looks at the checks again.", usual: 30 },
  "ci.release.check_wait_rounds": { title: "Rounds of waiting", about: "After this many rounds the release gives up and says so on the pull request.", unit: "rounds", usual: 5 },
  "ci.release.request_paths": { title: "What a business request may change", about: "Files inside a project a request from the chat may touch. Everything else is refused.", values: PATTERNS },
  "ci.release.request_extra_paths": { title: "What it may change outside a project", about: "Files anywhere in the repository a request may touch as well.", values: PATTERNS },
  "ci.release.ignored_paths": { title: "Files that start no release", about: "A change to these alone releases nothing.", values: PATTERNS },

  "ci.deploy.test_timeout_minutes": { title: "Stop the tests of a release after", about: "A release ends here when its tests hang.", usual: 30 },
  "ci.deploy.build_timeout_minutes": { title: "Stop the build after", about: "A release ends here when packing the product hangs.", usual: 30 },
  "ci.deploy.deploy_timeout_minutes": { title: "Stop the whole roll-out after", about: "A release ends here when putting it online hangs.", usual: 30 },
  "ci.deploy.rollout_timeout_seconds": { title: "Wait for the new version to start", about: "When it has not started after this time, the old version stays.", usual: 300 },
  "ci.deploy.poll_seconds": { title: "Pause between two looks at the start", about: "How often the release looks whether the new version has started.", usual: 5 },
  "ci.deploy.image_platform": { title: "Kind of server", about: "Images are built for this kind of processor. Most servers are linux/amd64.", usual: "linux/amd64", options: { "linux/amd64": "Intel and AMD servers", "linux/arm64": "ARM servers" } },
  "ci.deploy.scan_severity": { title: "Refuse a release with known security holes that are", about: "Every image is searched for known holes. Stricter means more releases wait for an update.", usual: "CRITICAL", options: { CRITICAL: "Critical", "CRITICAL,HIGH": "Critical or high", "CRITICAL,HIGH,MEDIUM": "Critical, high or medium" } },
  "ci.deploy.environment": { title: "Name of the live environment", about: "Your Git host shows releases under this name. You can ask for a second approval there.", values: "a name", usual: "production" },

  "ci.smoke.attempts": { title: "Ask the new version", about: "Right after a release the factory opens the public address this many times until it answers.", unit: "times", usual: 10 },
  "ci.smoke.delay_seconds": { title: "Pause between two questions", about: "How long it waits before it asks again.", usual: 15 },
  "ci.smoke.request_timeout_seconds": { title: "Wait for an answer", about: "No answer after this time counts as a failure.", usual: 10 },
  "ci.watch.attempts": { title: "Watch it after the release", about: "Then every address is looked at this many times. One that fails takes the whole release back.", unit: "times", usual: 6 },
  "ci.watch.delay_seconds": { title: "Pause between two looks at the product", about: "Longer pauses find problems that show up late.", usual: 10 },
  "ci.watch.baseline_attempts": { title: "Look before the release", about: "An address that did not answer before the release cannot fail because of it.", unit: "times", usual: 3 },
  "ci.mobile.rollout_percent": { title: "First phones that get an update", about: "A mobile update goes to this share of the phones first, and to everyone when nothing breaks.", usual: 10, most: 100 },

  "ci.retro.enabled": { title: "Learn from failures", about: "After a repair or a release that was taken back, an agent proposes the test or the rule that was missing.", usual: true },
  "ci.repair.max_attempts": { title: "Repairs of a red check", about: "How often the agent tries to repair a pull request on its own. 0 turns it off.", unit: "attempts", usual: 2, least: 0, most: 10 },
  "ci.repair.max_turns": { title: "Steps of one repair", about: "An agent works in steps: reading, changing, testing. It stops after this many.", unit: "steps", usual: 40 },
  "ci.repair.protected_paths": { title: "Files a repair may never change", about: "So that an agent cannot turn a check green by changing the check. The files of the Git host and of the agents count too.", values: PATTERNS },

  "ci.agent.timeout_minutes": { title: "Stop an agent on the server after", about: "It ends after this time, even when it is not done.", usual: 60 },
  "ci.agent.max_turns": { title: "Steps of one task", about: "An agent works in steps: reading, changing, testing. It stops after this many.", unit: "steps", usual: 50 },
  "ci.agent.records": { title: "Write down every run", about: "Job, model, duration, outcome and cost, never a prompt or an answer. The limit of a month needs it.", usual: true },

  "ci.dependabot.enabled": { title: "Update building blocks by itself", about: "Your product uses code of others. When this is on, pull requests with newer versions arrive on their own. Works on GitHub.", usual: false },
  "ci.dependabot.interval": { title: "Look for updates", about: "How often it looks for newer versions.", usual: "weekly", options: { daily: "Every day", weekly: "Every week", monthly: "Every month" } },
  "ci.dependabot.docker_interval": { title: "Look for updates of the base images", about: "Base images are what your server parts are packed on. They change less often.", usual: "monthly", options: { daily: "Every day", weekly: "Every week", monthly: "Every month" } },
  "ci.dependabot.open_pull_requests": { title: "Updates open at the same time", about: "For each project and kind of building block.", unit: "pull requests", usual: 1 },

  "ci.security.secret_scan_timeout_seconds": { title: "Stop the search for secrets after", about: "Before every commit the factory looks for passwords and keys. It ends after this time.", usual: 30 },
  "ci.security.code_scanning": { title: "Search the code for holes every week", about: "Runs only while the repository is public; a private one needs a paid plan for it.", usual: true },
  "ci.security.blocked_commands": { title: "Commands no agent may run", about: "A guard refuses a command that contains one of these.", values: "regular expressions, one on each line" },
  "ci.security.protected_files": { title: "Files no agent may edit", about: "Keys and certificates, each with the reason the agent is told.", values: "a list of pattern and reason", where: IN_THE_TEXT },
  "ci.security.protected_files.*": { title: "A file no agent may edit", about: "pattern names the file, reason is what the agent is told.", values: "pattern and reason" },

  "ci.review.timeout_seconds": { title: "Stop a review after", about: "make review lets the agents read your change. It ends after this time.", usual: 600 },
  "ci.review.max_diff_lines": { title: "Largest change a review reads", about: "Of a longer change it gets the list of files and reads them one by one.", unit: "lines", usual: 3000 },
  "ci.digest.timeout_seconds": { title: "Stop the summary after", about: "The short summary on a pull request ends after this time.", usual: 480 },
  "ci.digest.max_diff_lines": { title: "Largest change a summary reads", about: "For a longer change it uses the commit messages and the list of files.", unit: "lines", usual: 1500 },
};

const UNITS = { _minutes: "minutes", _seconds: "seconds", _percent: "percent", _usd: "US dollars", _days: "days" };
const WILD = Object.entries(GUIDE)
  .filter(([path]) => path.includes("*"))
  .map(([path, entry]) => [path.split("."), entry]);

const isLike = (pattern, keys) => pattern.length === keys.length && pattern.every((part, index) => part === "*" || part === keys[index]);

const unitOf = (path) => Object.entries(UNITS).find(([ending]) => path.endsWith(ending))?.[1];

export const guideTo = (path) => {
  const entry = GUIDE[path] ?? WILD.find(([pattern]) => isLike(pattern, path.split(".")))?.[1];
  const unit = entry && (entry.unit ?? unitOf(path));
  return entry && { ...entry, ...(unit && { unit }) };
};

export const nearestGuide = (path) => {
  for (let keys = path.split("."); keys.length > 0; keys = keys.slice(0, -1)) {
    const guide = guideTo(keys.join("."));
    if (guide) return { path: keys.join("."), ...guide };
  }
  return undefined;
};

const wholeNumber = ({ least = 1, most, unit }) => `a whole number, ${least} ${most === undefined ? "or more" : `to ${most}`}${unit ? `, in ${unit}` : ""}`;

const spoken = (value) => {
  if (typeof value === "boolean") return value ? "on" : "off";
  return Array.isArray(value) ? value.join(", ") : String(value);
};

export const possibleOf = (guide) => {
  if (guide.values) return guide.values;
  if (guide.options) return Object.entries(guide.options).map(([value, label]) => `${value} (${label.toLowerCase()})`).join(", ");
  if (typeof guide.usual === "boolean") return YES_NO;
  return typeof guide.usual === "number" || guide.unit ? wholeNumber(guide) : undefined;
};

export const usualOf = ({ usual }) => (usual === undefined ? undefined : spoken(usual));
