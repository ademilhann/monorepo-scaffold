import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deploySecretsOfMachine } from "./secrets.mjs";

const OWNER_ONLY = 0o600;
const FIRST_PORT = 9080;

export const envFolder = (config) => `.${config.product.name}`;

const localPorts = (config) => {
  const served = config.units.filter((unit) => unit.role !== "mobile");
  return served.map((unit, index) => ({ unit, port: FIRST_PORT + index }));
};

const localEnv = (config) => {
  const ports = localPorts(config);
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

const deployEnv = (config) => {
  const secrets = deploySecretsOfMachine(config);
  return [
    "# Values make deploy, make undo and make k8s-bootstrap need. Never commit this file.",
    "# GitHub does not give a secret back, so the release by hand reads its own copy from here.",
    "",
    ...secrets.flatMap((secret) => [`# ${secret.purpose}`, `${secret.name}=`]),
    "",
  ].join("\n");
};

export const writeEnvFiles = (root, config) => {
  const folder = path.join(root, envFolder(config));
  mkdirSync(folder, { recursive: true });
  const files = { "local.env": localEnv(config), "deploy.env": deployEnv(config) };
  return Object.entries(files).map(([name, text]) => {
    const file = path.join(folder, name);
    const created = !existsSync(file);
    if (created) writeFileSync(file, text);
    chmodSync(file, OWNER_ONLY);
    return { file: `${envFolder(config)}/${name}`, created };
  });
};
