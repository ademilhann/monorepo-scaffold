import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { hostOf } from "./plugins.mjs";
import { deploySecretsOfMachine, hostEnvFile, secretsOnlyHostHas } from "./secrets.mjs";

const OWNER_ONLY = 0o600;
const FIRST_PORT = 9080;

export const envFolder = (config) => `.${config.product.name}`;

const VALUE = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;

const valuesIn = (text) => new Map(text.split("\n").flatMap((line) => (VALUE.test(line) ? [VALUE.exec(line).slice(1)] : [])));

const localPorts = (config, values) => {
  const taken = new Set([...values].filter(([name]) => name.endsWith("__PORT")).map(([, port]) => Number(port)));
  const nextFree = () => {
    let port = FIRST_PORT;
    while (taken.has(port)) port += 1;
    taken.add(port);
    return port;
  };
  return config.units
    .filter((unit) => unit.role !== "mobile")
    .map((unit) => ({ unit, port: Number(values.get(`${unit.key}__PORT`)) || nextFree() }));
};

const localEnv = (config, values = new Map()) => {
  const ports = localPorts(config, values);
  const api = ports.find(({ unit }) => unit.role === "api");
  return [
    "# Values make dev-<unit> starts with on this machine. Never commit this file.",
    ...(ports.length > 0
      ? [`# A value after <UNIT>__ reaches only that unit: ${ports[0].unit.key}__PORT becomes PORT for ${ports[0].unit.name}.`]
      : []),
    "",
    ...ports.map(({ unit, port }) => `${unit.key}__PORT=${port}`),
    ...(api
      ? [
          "",
          "# The API answers a page from any address of this machine, and the frontends find it here",
          `${api.unit.key}__CORS_ORIGIN=*`,
          `VITE_API_URL=http://localhost:${api.port}`,
          `EXPO_PUBLIC_API_URL=http://localhost:${api.port}`,
        ]
      : []),
    "",
  ].join("\n");
};

const withMissingValues = (text, make) => {
  const values = valuesIn(text);
  const missing = [...valuesIn(make(values))].filter(([name]) => !values.has(name));
  if (missing.length === 0) return text;
  return `${text.trimEnd()}\n\n${missing.map(([name, value]) => `${name}=${value}`).join("\n")}\n`;
};

const emptyValues = (secrets) => secrets.flatMap((secret) => [`# ${secret.purpose}`, `${secret.name}=`]);

const deployEnv = (config) =>
  [
    "# Values make deploy, make undo and make k8s-bootstrap need. Never commit this file.",
    `# ${hostOf(config).called} does not give a secret back, so the release by hand reads its own copy from here.`,
    "",
    ...emptyValues(deploySecretsOfMachine(config)),
    "",
  ].join("\n");

const hostEnv = (config) =>
  [
    `# ${hostOf(config).tokens_note} Never commit this file.`,
    "",
    ...emptyValues(secretsOnlyHostHas(config)),
    "",
  ].join("\n");

export const writeEnvFiles = (root, config) => {
  const folder = path.join(root, envFolder(config));
  mkdirSync(folder, { recursive: true });
  const files = {
    "local.env": { make: (values) => localEnv(config, values), grows: true },
    "deploy.env": { make: () => deployEnv(config), grows: false },
    [hostEnvFile(config.repository.host)]: { make: () => hostEnv(config), grows: true },
  };
  return Object.entries(files).map(([name, { make, grows }]) => {
    const file = path.join(folder, name);
    const created = !existsSync(file);
    if (created) writeFileSync(file, make());
    else if (grows) writeFileSync(file, withMissingValues(readFileSync(file, "utf8"), make));
    chmodSync(file, OWNER_ONLY);
    return { file: `${envFolder(config)}/${name}`, created };
  });
};
