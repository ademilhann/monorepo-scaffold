const COLORS = { high: "b60205", low: "0e8a16", neutral: "5319e7", warning: "fbca04" };

export const labelsOf = ({ ci: { labels } }) => [
  { name: labels.agent_ready, color: COLORS.neutral, description: "The coding agent on the server implements this issue" },
  { name: labels.risk_high, color: COLORS.high, description: "Touches something a mistake would hurt" },
  { name: labels.risk_low, color: COLORS.low, description: "A mistake would be easy to take back" },
  { name: labels.skip_tests, color: COLORS.warning, description: "The head commit asked for no tests" },
  { name: labels.release_auto, color: COLORS.low, description: "The release took it" },
  { name: labels.release_refused, color: COLORS.high, description: "The release refused it" },
  { name: labels.release_lock, color: COLORS.high, description: "Stops releases until it is closed" },
];

const looksOf = ({ color, description }) => `${color} ${description ?? ""}`;

export const labelStatesOf = (labels) => new Map(labels.map((label) => [label.name, looksOf(label)]));

export const openLabelsOf = (config, known) => labelsOf(config).filter((label) => known.get(label.name) !== looksOf(label));
