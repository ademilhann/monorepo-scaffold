import { envFolder } from "./local-env.mjs";
import { githubSecrets } from "./secrets.mjs";

const SUPERPOWERS_STEPS = {
  codex: "Codex: open /plugins, search for superpowers and install it. Then trust the hooks of this repository with /hooks.",
  cursor: "Cursor: run /add-plugin superpowers in the agent chat.",
};

const agentSteps = ({ agents }) =>
  agents.superpowers ? agents.tools.map((tool) => SUPERPOWERS_STEPS[tool]).filter(Boolean) : [];

const serviceSteps = (config) =>
  config.units
    .filter((unit) => ["railway", "coolify"].includes(unit.provider) && !unit.service_id)
    .map((unit) => `Create the ${unit.provider} service of ${unit.name} and write its id as service_id in factory.yml.`);

const clusterSteps = (config) => {
  const clusters = Object.values(config.targets).filter((target) => target.provider === "kubernetes");
  return clusters.length > 0
    ? [
        "Look at the manifests under k8s/, then run make k8s-bootstrap once.",
        "Point the DNS of the addresses at the ingress of the cluster.",
      ]
    : [];
};

const mobileSteps = (config) =>
  config.projects
    .filter((project) => project.stack === "expo")
    .map((project) => `In ${project.path}: npx eas-cli init, npx eas-cli update:configure, and EXPO_PUBLIC_API_URL in the EAS environments.`);

const portalSteps = (config) =>
  config.projects
    .filter((project) => project.template === "requests")
    .map((project) => `Give ${project.name} its database, keys and first user: doc/guide/business-requests.md.`);

export const checklistOf = (config) => [
  ...agentSteps(config),
  `Fill ${envFolder(config)}/deploy.env, then run make factory-github: it sends the secrets and sets up labels, rules and the environment.`,
  ...serviceSteps(config),
  ...clusterSteps(config),
  ...mobileSteps(config),
  ...portalSteps(config),
  "Choose a license for your product. The one of the scaffold moved to factory/LICENSE.",
];

export const startCommands = (config) => config.units.map((unit) => `make dev-${unit.name}`);

export const summaryOf = (config) => {
  const secrets = githubSecrets(config).filter((secret) => !secret.optional).map((secret) => secret.name);
  return [
    `Product     ${config.product.title} (${config.product.name}, ${config.product.package})`,
    `Repository  ${config.repository.owner}/${config.repository.name}, released by ${config.repository.approvers.join(", ")}`,
    `Agents      ${config.agents.tools.join(", ") || "none"}; in CI: ${config.agents.ci_runner}; superpowers: ${config.agents.superpowers ? "yes" : "no"}`,
    ...config.units.map((unit) => `Unit        ${unit.name}: ${unit.stack}, ${unit.provider}${unit.url ? `, ${unit.url}` : ""}`),
    `Secrets     ${secrets.join(", ")}`,
  ];
};
