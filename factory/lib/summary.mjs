import { describeGrants } from "./connectors.mjs";
import { AGENTS } from "./plugins.mjs";

export const startCommands = (config) => config.units.map((unit) => `make dev-${unit.name}`);

const titlesOf = (names) => names.map((name) => AGENTS.find((agent) => agent.name === name)?.title ?? name).join(", ");

export const summaryOf = (config) => [
  `Product       ${config.product.title} (${config.product.name}, ${config.product.package})`,
  `Code          ${config.repository.owner}/${config.repository.name}, released by ${config.repository.approvers.join(", ")}`,
  `AI            ${titlesOf(config.agents.tools) || "none"}; on the server: ${titlesOf([config.agents.ci_runner])}`,
  `Its skills    ${config.agents.skill_packs.join(", ") || "only those of the factory"}`,
  ...(describeGrants(config.agents.connectors) ? [`It may read   ${describeGrants(config.agents.connectors)}`] : []),
  ...config.units.map((unit) => `Part          ${unit.name}: ${[unit.stack, unit.model, unit.database, unit.provider].filter(Boolean).filter((word) => word !== "none").join(", ")}${unit.url ? `, ${unit.url}` : ""}`),
];
