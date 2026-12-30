import { existsSync } from "node:fs";
import path from "node:path";

const FLAG_OF = {
  "run-agent": "agent",
  "agent.yml": "agent",
  "agent-runs.yml": "records",
  "build-request.yml": "request_builds",
  "retro.yml": "retro",
  "security.yml": "code_scanning",
  "ci-failure-analysis.yml": "agent",
  "mobile.yml": "mobile",
  "release-mobile.yml": "mobile",
  "deploy.yml": "units",
  "merge-release.yml": "units",
  "release-unit.yml": "units",
  "release-on-approve.yml": "units",
  "release-approval-trigger.yml": "units",
  "release-rollback.yml": "units",
};

const isWanted = ({ flags }, name) => !(name in FLAG_OF) || flags[FLAG_OF[name]];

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


const placesOf = ({ folder, list, context }) => [
  ...list(`${folder}/workflows`)
    .filter((file) => isWanted(context, file))
    .map((file) => [`.github/workflows/${file}`, `${folder}/workflows/${file}`]),
  ...list(`${folder}/actions`)
    .filter((file) => isWanted(context, path.dirname(file)))
    .map((file) => [`.github/actions/${file}`, `${folder}/actions/${file}`]),
];

export const filesOf = (source) => {
  const { root, config, render, notice } = source;
  return [
    ...placesOf(source).map(([file, template]) => [file, render(template)]),
    ...(config.ci.dependabot.enabled ? [[".github/dependabot.yml", notice + dependabotFile(root, config)]] : []),
    [".github/CODEOWNERS", notice + codeOwnersFile(config)],
  ];
};
