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

const tryTarget = (unit) => `.PHONY: try-${unit.name}
try-${unit.name}: ## Start ${unit.name}, look at it and stop it: OPEN="/ /other" RUN="command with \$$UNIT_URL" WITH=<unit>
	@node factory/bin/try.mjs ${unit.name}
`;

export const projectsMakefile = (config) =>
  `PROJECTS := ${config.projects.map((project) => project.name).join(" ")}
UNITS := ${config.units.map((unit) => unit.name).join(" ")}
DEV_UNITS := ${config.units.filter((unit) => unit.role !== "mobile").map((unit) => unit.name).join(" ")}

${[...config.projects.map(delegator), ...config.units.map(devTarget), ...config.units.filter((unit) => unit.role !== "mobile").map(tryTarget)].join("\n")}`;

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
