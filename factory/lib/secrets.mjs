import { flagsOf } from "./context.mjs";
import { AGENTS, describeSecret, HOSTS, MODELS, PLUGINS, REGISTRIES, secretsOf, TARGETS } from "./plugins.mjs";

const SOURCES = {
  EXPO_TOKEN: { page: () => "https://expo.dev/settings/access-tokens", how: "Create a token, give it the name of this repository and copy it." },
};

export const sourceOf = (config, name) => {
  const { page, how } = describeSecret(config, name);
  return { page: SOURCES[name]?.page?.(config) ?? page, how: SOURCES[name]?.how ?? how };
};

const asked = ({ name, purpose, optional, multiline, made_here: madeHere }) => ({
  name,
  purpose,
  ...(optional && { optional }),
  ...(multiline && { multiline }),
  ...(madeHere && { made_here: madeHere }),
});

const isFirst = ({ name }, index, all) => all.findIndex((other) => other.name === name) === index;

const isKeptAt = (place) => (secret) => !(place === "host" ? secret.only_on_machine : secret.only_in_ci);

const deploySecrets = (config, place) => {
  const flags = flagsOf(config);
  return [
    ...secretsOf(config, TARGETS),
    ...(flags.served ? secretsOf(config, REGISTRIES) : []),
    ...(flags.mobile ? [{ name: "EXPO_TOKEN", purpose: "Expo access token that builds and publishes the app" }] : []),
  ]
    .filter(isKeptAt(place))
    .filter(isFirst)
    .map(asked);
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

export const hostSecrets = (config) => [
  ...secretsOf(config, [...AGENTS, ...MODELS]).map(asked),
  ...secretsOf(config, HOSTS).map(asked),
  ...deploySecrets(config, "host"),
  ...buildSecrets(config),
];

export const deploySecretsOfMachine = (config) => deploySecrets(config, "machine");

const NAMES_OF_PLUGINS = new Set(PLUGINS.flatMap(({ secrets }) => secrets.map(({ name }) => name)));

export const leftoverSecrets = (config, known) => {
  const needed = new Set(hostSecrets(config).map(({ name }) => name));
  return [...known].filter((name) => NAMES_OF_PLUGINS.has(name) && !needed.has(name));
};

export const hostEnvFile = (host = "github") => `${host}.env`;

export const isLine = ({ multiline }) => !multiline;

export const secretsOnlyHostHas = (config) => {
  const ofMachine = new Set(deploySecretsOfMachine(config).map(({ name }) => name));
  return hostSecrets(config).filter((secret) => isLine(secret) && !secret.made_here && !ofMachine.has(secret.name));
};
