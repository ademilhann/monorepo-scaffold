import { agentSecretOf, flagsOf } from "./context.mjs";

const PROVIDER_TOKENS = {
  railway: { name: "RAILWAY_TOKEN", purpose: "Railway project token of the production environment" },
  coolify: { name: "COOLIFY_TOKEN", purpose: "Coolify API token with the read, write and deploy permissions" },
};

const releaseTokenPage = ({ repository }) =>
  `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({
    name: `${repository.name} release`.slice(0, 40),
    description: "Pushes release branches and merges approved pull requests",
    target_name: repository.owner,
    expires_in: "365",
    contents: "write",
    pull_requests: "write",
    issues: "write",
    workflows: "write",
    actions: "write",
  })}`;

const imageTokenPage = ({ repository }) =>
  `https://github.com/settings/tokens/new?${new URLSearchParams({ scopes: "write:packages", description: `${repository.name} images` })}`;

export const coolifyAddress = ({ targets }) => Object.values(targets).find((target) => target.provider === "coolify")?.url ?? "";

const SOURCES = {
  CLAUDE_CODE_OAUTH_TOKEN: { how: "claude setup-token opens your browser and then prints a token that is valid for a year. It uses your Claude plan." },
  OPENAI_API_KEY: { page: () => "https://platform.openai.com/api-keys", how: "Create a key for this repository and copy it. It is shown once." },
  CURSOR_API_KEY: { page: () => "https://cursor.com/dashboard", how: "Look for API keys in the dashboard, create one and copy it." },
  REPO_PAT: {
    page: releaseTokenPage,
    how: "The page is filled in already. Choose Only select repositories, pick this repository, press Generate token and copy it. It ends after a year; run this step again then.",
  },
  DIGITALOCEAN_ACCESS_TOKEN: { page: () => "https://cloud.digitalocean.com/account/api/tokens/new", how: "Give it a name and write access to Kubernetes and the registry, then copy it." },
  RAILWAY_TOKEN: { page: () => "https://railway.com/dashboard", how: "Open the project, then Settings, Tokens. Choose the production environment and press Create." },
  COOLIFY_TOKEN: { page: (config) => `${coolifyAddress(config)}/security/api-tokens`, how: "Mark read, write and deploy, create the token and copy it. API access has to be on in the settings of Coolify." },
  EXPO_TOKEN: { page: () => "https://expo.dev/settings/access-tokens", how: "Create a token, give it the name of this repository and copy it." },
  REGISTRY_PASSWORD: { page: (config) => (config.registry.provider === "ghcr" ? imageTokenPage(config) : ""), how: "A token or password that may push images." },
};

export const sourceOf = (config, name) => ({ page: SOURCES[name]?.page?.(config) ?? "", how: SOURCES[name]?.how ?? "" });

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

const isOfBot = ({ name }) => name.startsWith("RELEASE_BOT_");

export const isLine = ({ multiline }) => !multiline;

export const secretsOnlyGithubHas = (config) => {
  const ofMachine = new Set(deploySecretsOfMachine(config).map(({ name }) => name));
  return githubSecrets(config).filter((secret) => isLine(secret) && !isOfBot(secret) && !ofMachine.has(secret.name));
};
