import { agentSecretOf, flagsOf } from "./context.mjs";

const PROVIDER_TOKENS = {
  railway: { name: "RAILWAY_TOKEN", purpose: "Railway project token of the production environment" },
  coolify: { name: "COOLIFY_TOKEN", purpose: "Coolify API token with the deploy permission" },
};

const AGENT_PURPOSE = {
  CLAUDE_CODE_OAUTH_TOKEN: "lets Claude Code work in CI (claude setup-token prints it)",
  OPENAI_API_KEY: "lets Codex work in CI",
  CURSOR_API_KEY: "lets the Cursor agent work in CI",
};

const agentSecrets = (config) => {
  const name = agentSecretOf(config);
  return name ? [{ name, purpose: AGENT_PURPOSE[name] }] : [];
};

const releaseSecrets = () => [
  {
    name: "REPO_PAT",
    purpose: "fine-grained token that pushes release branches (contents, pull requests, issues, workflows, actions: write)",
  },
  { name: "RELEASE_BOT_APP_ID", purpose: "id of the GitHub App that opens agent pull requests", optional: true },
  { name: "RELEASE_BOT_PRIVATE_KEY", purpose: "private key of that GitHub App", optional: true, multiline: true },
];

const registrySecrets = (config, place) => {
  const { provider } = config.registry;
  if (provider === "digitalocean") return [];
  if (provider === "ghcr" && place === "github") return [];
  return [
    { name: "REGISTRY_USERNAME", purpose: "account that pushes images" },
    { name: "REGISTRY_PASSWORD", purpose: "token of that account (write:packages for ghcr)" },
  ];
};

const deploySecrets = (config, place) => {
  const flags = flagsOf(config);
  const digitalOcean = flags.doks || config.registry.provider === "digitalocean";
  const providers = new Set(Object.values(config.targets).map((target) => target.provider));
  return [
    ...(digitalOcean ? [{ name: "DIGITALOCEAN_ACCESS_TOKEN", purpose: "DigitalOcean API token" }] : []),
    ...(flags.kubeconfig && place === "github"
      ? [{ name: "KUBECONFIG", purpose: "kubeconfig file of the cluster", multiline: true }]
      : []),
    ...Object.entries(PROVIDER_TOKENS)
      .filter(([provider]) => providers.has(provider))
      .map(([, secret]) => secret),
    ...(flags.served ? registrySecrets(config, place) : []),
    ...(flags.mobile ? [{ name: "EXPO_TOKEN", purpose: "Expo access token that builds and publishes the app" }] : []),
  ];
};

const buildSecrets = (config) =>
  config.units
    .filter((unit) => unit.role === "ui")
    .map((unit) => ({
      name: `BUILD_ENV_${unit.key}`,
      purpose: `build arguments of ${unit.name}, one KEY=VALUE per line`,
      optional: true,
      multiline: true,
    }));

export const githubSecrets = (config) => [
  ...agentSecrets(config),
  ...releaseSecrets(),
  ...deploySecrets(config, "github"),
  ...buildSecrets(config),
];

export const deploySecretsOfMachine = (config) => deploySecrets(config, "machine");
