export const startCommands = (config) => config.units.map((unit) => `make dev-${unit.name}`);

export const summaryOf = (config) => [
  `Product     ${config.product.title} (${config.product.name}, ${config.product.package})`,
  `Repository  ${config.repository.owner}/${config.repository.name}, released by ${config.repository.approvers.join(", ")}`,
  `Agents      ${config.agents.tools.join(", ") || "none"}; in CI: ${config.agents.ci_runner}; superpowers: ${config.agents.superpowers ? "yes" : "no"}`,
  ...config.units.map((unit) => `Unit        ${unit.name}: ${unit.stack}, ${unit.provider}${unit.url ? `, ${unit.url}` : ""}`),
];
