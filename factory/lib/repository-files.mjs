import { existsSync } from "node:fs";
import path from "node:path";

const DEFAULT_REVIEWERS = "*";

const ECOSYSTEMS = [
  { file: "pom.xml", ecosystem: "maven" },
  { file: "go.mod", ecosystem: "gomod" },
  { file: "package.json", ecosystem: "npm" },
  { file: "requirements.txt", ecosystem: "pip" },
  { file: "ui/package.json", ecosystem: "npm", folder: "/ui" },
  { file: "Dockerfile", ecosystem: "docker" },
];

const update = ({ ecosystem, directory, interval, limit, target }) => `  - package-ecosystem: ${ecosystem}
    directory: "${directory}"
    schedule:
      interval: ${interval}
    open-pull-requests-limit: ${limit}
    commit-message:
      prefix: chore
      include: scope
    groups:
      minor-and-patch:
        update-types: [minor, patch]
${target}`;

export const dependabotFile = (root, config) => {
  const { interval, docker_interval: dockerInterval, open_pull_requests: limit } = config.ci.dependabot;
  const target = `    target-branch: ${config.repository.default_branch}\n`;
  const projects = config.projects.flatMap((project) =>
    ECOSYSTEMS.filter(({ file }) => existsSync(path.join(root, project.path, file))).map(({ ecosystem, folder = "" }) =>
      update({
        ecosystem,
        directory: `/${project.path}${folder}`,
        interval: ecosystem === "docker" ? dockerInterval : interval,
        limit,
        target,
      }),
    ),
  );
  const actions = update({ ecosystem: "github-actions", directory: "/", interval, limit, target }).replace(
    'directory: "/"',
    'directories: ["/", "/.github/actions/*"]',
  );
  return `version: 2\nupdates:\n${[actions, ...projects].join("\n")}`;
};

export const codeOwnersFile = (config) => {
  const owners = config.repository.approvers.map((login) => `@${login}`).join(" ");
  return owners ? `${DEFAULT_REVIEWERS} ${owners}\n` : "";
};

const delegator = (project) => `.PHONY: help-${project.name}
help-${project.name}:
	@$(MAKE) -C ${project.path} help
${project.name}-%:
	@$(MAKE) -C ${project.path} $*
`;

const devTarget = (unit) => {
  const app = unit.app ? ` APP=${unit.app}` : "";
  const sameByProject = unit.name === unit.project ? `.PHONY: ${unit.project}-dev\n${unit.project}-dev: dev-${unit.name}\n` : "";
  return `.PHONY: dev-${unit.name}
dev-${unit.name}: ## Start ${unit.name} on this machine
	@bash scripts/env/with-env.sh local ${unit.name} $(MAKE) -C ${unit.path} dev${app}
${sameByProject}`;
};

export const projectsMakefile = (config) =>
  `PROJECTS := ${config.projects.map((project) => project.name).join(" ")}
UNITS := ${config.units.map((unit) => unit.name).join(" ")}
DEV_UNITS := ${config.units.filter((unit) => unit.role !== "mobile").map((unit) => unit.name).join(" ")}

${[...config.projects.map(delegator), ...config.units.map(devTarget)].join("\n")}`;

const STARTED = "<!-- factory:projects -->";
const ENDED = "<!-- factory:end -->";

const projectRow = (project) => `| \`${project.name}\` | \`${project.path}\` | ${project.title} |`;

const unitRow = (config, unit) =>
  `| \`${unit.name}\` | ${unit.provider} | \`${config.ci.branches.release_prefix}${unit.name}\` | ${unit.url || "-"} |`;

export const projectTables = (config) =>
  [
    STARTED,
    "",
    "| Project | Folder | What it is |",
    "|---------|--------|------------|",
    ...config.projects.map(projectRow),
    "",
    "| Released unit | Runs on | Release branch | Address |",
    "|---------------|---------|----------------|---------|",
    ...config.units.map((unit) => unitRow(config, unit)),
    "",
    ENDED,
  ].join("\n");

export const withProjectTables = (text, config) => {
  const from = text.indexOf(STARTED);
  const to = text.indexOf(ENDED);
  if (from < 0 || to < from) return text;
  return text.slice(0, from) + projectTables(config) + text.slice(to + ENDED.length);
};
