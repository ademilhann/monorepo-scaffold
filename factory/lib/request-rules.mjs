const TEMPLATE = "requests";
const SHARED_SCOPE = "all";
const ROLES_WITH_SCREEN = new Set(["ui", "mobile", "portal"]);

const isOpen = (project) => project.open_to_requests !== false;

const scopesOf = (config, projects) => {
  const units = projects.flatMap((project) => [
    { name: project.name, role: project.role },
    ...config.units.filter((unit) => unit.project === project.name).map(({ name, role }) => ({ name, role })),
  ]);
  const scopes = new Map(units.map(({ name, role }) => [name, ROLES_WITH_SCREEN.has(role)]));
  return [...scopes, [SHARED_SCOPE, [...scopes.values()].some(Boolean)]].map(([name, hasScreen]) => ({ name, hasScreen }));
};

export const requestRules = (config) => {
  const { product, repository, ci } = config;
  const projects = config.projects.filter(isOpen);
  return {
    source: 'Generated from factory.yml by "make factory-sync". Do not edit.',
    repository: {
      owner: repository.owner,
      name: repository.name,
      branch: repository.default_branch,
      approvers: repository.approvers,
    },
    rules: {
      product: product.title || product.name,
      about: product.description,
      branchPrefix: ci.branches.request_prefix,
      manualStepsHeading: ci.release.manual_steps_heading,
      longestHeader: ci.commits.max_subject_length,
      projects: projects.map(({ name, title, path, stack }) => ({ name, title, path, stack })),
      scopes: scopesOf(config, projects),
      openPaths: [
        ...projects.flatMap((project) => ci.release.request_paths.map((pattern) => `${project.path}/${pattern}`)),
        ...ci.release.request_extra_paths,
      ],
      closedPaths: ci.risk.gates,
    },
  };
};

const databaseNote = 'Generated from factory.yml by "make factory-sync". Do not edit.';

export const requestRulesFiles = (config) =>
  config.projects
    .filter((project) => project.template === TEMPLATE)
    .flatMap((project) => [
      [`${project.path}/internal/rules/rules.json`, `${JSON.stringify(requestRules(config), null, 2)}\n`],
      [`${project.path}/scripts/database.env`, `# ${databaseNote}\nDATABASE=${project.database}\n`],
    ]);
